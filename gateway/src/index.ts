/**
 * ValphaSignet edge gateway — Cloudflare Worker (TypeScript / Hono).
 *
 * Market-data fan-out for the app: quotes, candles, news, and the pre-open
 * warm. Serves the hot read paths outside the SvelteKit request lifecycle.
 * Auth is dual-mode: a Clerk RS256 JWT
 * for browser-direct calls, or `INTERNAL_API_SECRET` for BFF / cron callers.
 *
 * Bindings (see root `wrangler.jsonc`): D1 `DB`, DO `FINNHUB_BUDGET`, and the
 * config/secrets in `Env`.
 */
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import type { AuthContext, Env } from './env';
import { resolveAuth } from './auth';
import { handleQuotesBatch } from './routes/quotes';
import { handleCandles } from './routes/candles';
import { handleHistory, warmHistory } from './routes/history';
import { handleEconomicCalendar } from './routes/economic-calendar';
import { handleNews } from './routes/news';
import { handleSymbolNews } from './routes/symbol-news';
import { warmCrumb } from './providers/yahoo';
import { handleSectors } from './routes/sectors';
import { handleWarm } from './routes/warm';
import { handleAlertCheck } from './routes/alert-check';
import { handleEconomicCheck } from './routes/economic-check';
import { handleWsQuotes } from './routes/ws-quotes';
import { handleClerkProxy } from './routes/clerk-proxy';
import { handleNotifications } from './routes/notifications';
import { handleWatchlist, handleWatchlistAdd, handleWatchlistRemove, handleWatchlistPatch } from './routes/watchlist';
import {
	handleAlertRulesList,
	handleAlertRuleCreate,
	handleAlertRuleUpdate,
	handleAlertRuleDelete
} from './routes/alert-rules';
import { handleDailyInsight } from './routes/daily-insight';
import { handleLogoid } from './routes/logoid';
import { handleEarningsInsight } from './routes/earnings-insight';
import { handleAuthToken } from './routes/auth-token';
import { handleTestLine } from './routes/test-line';
import { handleTestLineAi } from './routes/test-line-ai';
import { handleStripeCheckout, handleStripePortal, handleStripeWebhook } from './routes/stripe';
import { handleSubscription, handleTrades, handleEquity, handleAssets, handleNotificationPreferences } from './routes/user-data';
import { recordPricesToSupabase } from './lib/price-history';
import { pruneD1 } from './db';
import { pruneNotifications } from './lib/supabase-rest';

// Re-export so wrangler can resolve the DO classes from the entry module.
export { FinnhubBudgetDO } from './finnhub-budget.do';
export { FinnhubStreamDO } from './finnhub-stream.do';

type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };
const app = new Hono<AppEnv>();

app.onError((err, c) => {
	console.error('[gateway] uncaught error:', err);
	return c.json({ error: 'Internal error' }, 500);
});

/** CORS: locked to the deployed site origin (Bearer auth, no cookies). */
app.options('*', (c) =>
	new Response(null, {
		status: 204,
		headers: corsHeaders(c.env, c.req.header('origin'))
	})
);
app.use(
	'*',
	createMiddleware<AppEnv>(async (c, next) => {
		await next();
		// Attach CORS to every response (including errors).
		for (const [k, v] of Object.entries(corsHeaders(c.env, c.req.header('origin')))) c.header(k, v, { append: false });
	})
);

/**
 * Reflective CORS: echo the request Origin back IF it matches an allowlist
 * (production domain, main Vercel domain, any valphasignet-* Vercel preview
 * deployment URL, localhost for dev). Unknown origins fall back to the
 * hardcoded SITE_ORIGIN (which won't match their request → browser blocks).
 * Still secure: the gateway is Clerk-JWT-authed regardless of CORS.
 */
function corsHeaders(env: Env, requestOrigin?: string): Record<string, string> {
	const isAllowed = (o: string) =>
		o === env.SITE_ORIGIN ||
		/^https:\/\/(www\.)?valphasignet\.xyz$/.test(o) ||
		o === 'https://valphasignet.vercel.app' ||
		/^https:\/\/valphasignet-[a-z0-9]+-.*\.vercel\.app$/i.test(o) ||
		/^http:\/\/localhost:\d+$/.test(o);
	// Never fall back to '*' — combined with Allow-Credentials below, that
	// would be a credentialled CORS hole. Unknown origins get the literal
	// SITE_ORIGIN (which won't match their request → browser blocks them).
	const allow = requestOrigin && isAllowed(requestOrigin) ? requestOrigin : env.SITE_ORIGIN ?? '';
	return {
		'Access-Control-Allow-Origin': allow,
		'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
		'Access-Control-Allow-Headers': 'Authorization, Content-Type',
		'Access-Control-Allow-Credentials': 'true',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin'
	};
}

/** Dual auth: internal secret OR verified Clerk JWT, else 401. */
const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
	const ctx = await resolveAuth(c.req.header('authorization'), c.env);
	if (!ctx) return c.text('Unauthorized', 401);
	c.set('auth', ctx);

	// Per-client rate limit on user-facing reads. Trusted internal callers
	// (BFF/cron, `kind: 'internal'`) are exempt — they're cron-scheduled and
	// Finnhub-budget-constrained, and share Vercel's egress IP (keying by IP
	// would false-throttle them). Authenticated users are limited per userId
	// (`u:<sub>`) — accurate, no NAT/egress-IP collisions. 200 req/min ceiling
	// is ~4-10x normal UI load (quotes poll ~6/min, notifications 1/min).
	// FAIL-OPEN: if the Rate Limiting binding itself errors (platform blip),
	// allow the request rather than 500-ing every authed route at once.
	if (ctx.kind === 'clerk') {
		try {
			const { success } = await c.env.RATE_LIMITER.limit({ key: `u:${ctx.sub}` });
			if (!success) {
				return c.text('Too Many Requests', 429, { 'Retry-After': '60' });
			}
		} catch (e) {
			console.error('[ratelimit] binding failed, failing open:', e instanceof Error ? e.message : e);
		}
	}

	await next();
});

// --- health (no auth) ---
app.get('/healthz', (c) => c.text('ok'));

// --- app token exchange (Clerk JWT → 15-min app token) ---
// Rate-limited per client IP: every call does an RSA verify + potential JWKS
// refresh, so an unthrottled endpoint is a cheap CPU-DoS vector.
// FAIL-OPEN on binding errors (same rationale as requireAuth).
app.post('/auth/token', async (c) => {
	const ip = c.req.header('cf-connecting-ip') || 'unknown';
	try {
		const { success } = await c.env.RATE_LIMITER.limit({ key: `ip:${ip}` });
		if (!success) return c.text('Too Many Requests', 429, { 'Retry-After': '60' });
	} catch (e) {
		console.error('[ratelimit] binding failed, failing open:', e instanceof Error ? e.message : e);
	}
	const auth = c.req.header('authorization');
	return handleAuthToken(c.env, auth);
});

// --- Clerk FAPI caching proxy (no auth — public pass-through with KV cache) ---
app.all('/clerk-api/*', (c) => handleClerkProxy(c.env, new URL(c.req.url), c.req.raw));

// --- real-time trade stream (WS upgrade; auth verified inside the handler) ---
// Hono can't short-circuit a 101 Upgrade through JSON middleware, so this raw
// handler runs before `requireAuth` and verifies the Clerk JWT itself.
app.all('/ws/quotes', (c) => handleWsQuotes(c.env, new URL(c.req.url), c.req.raw));

// --- market-data (authed) ---
app.get('/quotes/batch', requireAuth, (c) => handleQuotesBatch(c.env, c.req.query('symbols') ?? '', c.executionCtx));
app.get('/candles/:symbol', requireAuth, (c) =>
	handleCandles(c.env, c.req.param('symbol'), new URL(c.req.url).searchParams)
);
app.get('/history/:symbol', requireAuth, (c) =>
	handleHistory(c.env, c.req.param('symbol'), new URL(c.req.url).searchParams, c.executionCtx)
);
app.get('/news', requireAuth, (c) => handleNews(c.env, new URL(c.req.url).searchParams));
app.get('/news/:symbol', requireAuth, (c) => handleSymbolNews(c.env, c.req.param('symbol')));
app.get('/sectors', requireAuth, (c) => handleSectors(c.env));
app.get('/economic-calendar', requireAuth, (c) =>
	handleEconomicCalendar(c.env, new URL(c.req.url).searchParams)
);
app.get('/daily-insight', requireAuth, (c) => handleDailyInsight(c.env));
app.get('/logoid/:symbol', requireAuth, (c) => handleLogoid(c.env, c.req.param('symbol')));
	app.get('/earnings-insight', requireAuth, (c) => handleEarningsInsight(c.env, new URL(c.req.url).searchParams));

	// --- LINE delivery test (authed) ---
	// Sends sample Flex Bubble + economic + text messages to all LINE-linked
	// users so you can verify the push pipeline end-to-end. Behind requireAuth
	// (internal secret OR Clerk JWT) so it can't be triggered anonymously.
	app.get('/test-line', requireAuth, (c) => handleTestLine(c.env));

	// --- LINE AI-insight test (authed) ---
	// Exercises the REAL alert-check AI path on demand: D1 quote → Finnhub
	// news → Nemotron/OpenRouter insight → production LINE Flex bubble.
	// `symbol=` (default NVDA), optional `userId=` to target one user.
	app.get('/test-line-ai', requireAuth, (c) =>
		handleTestLineAi(c.env, new URL(c.req.url).searchParams)
	);

// User-scoped reads fronted by the Worker (no Vercel cold start). Auth via
// Clerk JWT → sub is the Supabase user_id. Writes stay on the Vercel BFF.
app.get('/notifications', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleNotifications(c.env, a.sub, new URL(c.req.url));
});
app.get('/watchlist', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleWatchlist(c.env, a.sub);
});

// Watchlist + alert-rule WRITES on the Worker (Phase 2 of the BFF migration):
// same validation, tier limits, and semantics as the BFF routes they mirror.
// Clerk-only — the internal secret must not mutate user data.
app.post('/watchlist', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleWatchlistAdd(c.env, a.sub, c.req.raw);
});
app.delete('/watchlist', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleWatchlistRemove(c.env, a.sub, new URL(c.req.url));
});
app.patch('/watchlist', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleWatchlistPatch(c.env, a.sub, c.req.raw);
});

app.get('/alert-rules', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleAlertRulesList(c.env, a.sub);
});
app.post('/alert-rules', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleAlertRuleCreate(c.env, a.sub, c.req.raw);
});
app.put('/alert-rules', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleAlertRuleUpdate(c.env, a.sub, c.req.raw);
});
app.delete('/alert-rules', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleAlertRuleDelete(c.env, a.sub, new URL(c.req.url));
});

// Hot per-user reads fronted by the Worker (no Vercel cold start) — same
// responses as the BFF routes they mirror. Clerk-only: the internal secret
// must not read arbitrary users' data.
app.get('/subscription', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleSubscription(c.env, a.sub);
});
app.get('/trades', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleTrades(c.env, a.sub, new URL(c.req.url));
});
app.get('/equity', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleEquity(c.env, a.sub);
});
app.get('/assets', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleAssets(c.env, a.sub, new URL(c.req.url), c.executionCtx);
});
app.get('/notification-preferences', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleNotificationPreferences(c.env, a.sub);
});

// --- Stripe BFF (checkout / portal / webhook) ---------------------------
// Webhook first: it's public but Stripe-signature-verified (raw body), so it
// bypasses requireAuth like /clerk-api and /ws/quotes.
app.post('/stripe/webhook', (c) => handleStripeWebhook(c.env, c.req.raw));
app.post('/stripe/checkout', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleStripeCheckout(c.env, a.sub, c.req.raw);
});
app.post('/stripe/portal', requireAuth, (c) => {
	const a = c.get('auth');
	if (a.kind !== 'clerk') return c.text('Unauthorized', 401);
	return handleStripePortal(c.env, a.sub);
});

// --- cron (internal secret via requireAuth) ---
app.post('/cron/warm', requireAuth, (c) => handleWarm(c.env));
app.post('/cron/alert-check', requireAuth, (c) => handleAlertCheck(c.env, true));

// Operator force-refresh (ignores market hours) — backs the dashboard
// "Refresh data" button via the BFF `/api/warm/trigger` proxy.
app.post('/admin/refresh', requireAuth, (c) => handleWarm(c.env, true));



// Demand-warm throttle (per-isolate): gates the fetch-path warm so each
// isolate triggers at most one warm per DEMAND_WARM_GAP_MS. See fetch().
let lastDemandWarmAt = 0;
const DEMAND_WARM_GAP_MS = 120_000;

/**
 * Worker entry. Cron Triggers invoke `scheduled` (not `fetch`), so the
 * handlers are wired here directly — they bypass HTTP auth since the platform
 * is the caller.
 *
 * Two cron triggers (see wrangler.jsonc `["25 13 * * 1-5", "* * * * *"]`):
 *   - `* * * * *`       every minute      → handleWarm → handleAlertCheck,
 *                                          plus gated sub-jobs: price recording
 *                                          (every 5m), economic-check (every 4h),
 *                                          history warm (every 15m). Alert-check
 *                                          self-skips when the market is closed
 *                                          or Supabase isn't configured.
 *   - `25 13 * * 1-5`   pre-market weekday → warmCrumb → handleWarm.
 *
 * The `.cron` string on the controller routes each invocation to its handler.
 */
export default {
	fetch: (req: Request, env: Env, ctx: ExecutionContext) => {
		// Demand-warm: if this isolate hasn't triggered a warm in 2 min, fire
		// one on the incoming request. handleWarm reads fresh quotes first and
		// only fetches stale/missing symbols, so this is a near-no-op when the
		// every-minute cron is healthy (everything fresh -> skips L3). It only
		// does real work — and recovers freshness — when the Cloudflare cron
		// trigger has stalled (observed periodically on the free plan). Cheap
		// gate (a Date check); the warm itself is non-blocking via waitUntil.
		const now = Date.now();
		if (now - lastDemandWarmAt > DEMAND_WARM_GAP_MS) {
			lastDemandWarmAt = now;
			ctx.waitUntil(handleWarm(env).catch((e) => console.error('[demand-warm] failed:', e)));
		}
		return app.fetch(req, env, ctx);
	},
	async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
		if (controller.cron === '* * * * *') {
			// Warm quotes and evaluate alerts as SIBLINGS, not a chain — if the
			// warm rejects, alert-check still runs (its 90s freshness filter
			// simply skips stale symbols this tick). Previously a warm rejection
			// skipped alerts AND left an unhandled rejection in waitUntil.
			ctx.waitUntil(
				Promise.allSettled([handleWarm(env), handleAlertCheck(env)]).then((rs) => {
					for (const r of rs) if (r.status === 'rejected') console.error('[cron] job failed:', r.reason);
				})
			);
		// Keep the Vercel serverless functions warm (prevents 8-10s cold
		// starts on Hobby plan). Two slowest first-hit routes only — screener
		// and recommendations were trimmed (rarely first-hit; edge-reads moved
		// hot reads off Vercel anyway). Fire-and-forget, bounded to 8s.
		ctx.waitUntil(
			Promise.all(
				['/api/health', '/api/market-news?limit=5'].map(
					(path) =>
						fetch(`https://www.valphasignet.xyz${path}`, { signal: AbortSignal.timeout(8_000) }).catch(() => {})
				)
			)
		);
			// Record prices to Supabase every 5 minutes during market hours
			// so sparkline charts have live data.
			if (new Date().getUTCMinutes() % 5 === 0) {
				ctx.waitUntil(recordPricesToSupabase(env));
			}
			// Check for high-impact economic events every 4 hours
			if (new Date().getUTCHours() % 4 === 0 && new Date().getUTCMinutes() < 5) {
				ctx.waitUntil(handleEconomicCheck(env));
			}
		// Warm 1y history cache for tracked symbols every 15 minutes.
		// Pre-warm Yahoo crumb first so the history fetch doesn't stall.
		if (new Date().getUTCMinutes() % 15 === 0) {
			ctx.waitUntil(warmCrumb(env).then(() => warmHistory(env)));
		}
		// Daily D1 housekeeping (03:00 UTC window): prune warm_runs /
		// ai_insights / economic_alerts_sent, stray cached_news rows, and
		// old Supabase notifications (read >90d, unread >30d).
		// Idempotent — safe if multiple ticks in the 03:00-03:04 window run it.
		if (new Date().getUTCHours() === 3 && new Date().getUTCMinutes() < 5) {
			ctx.waitUntil(pruneD1(env.DB).catch((e) => console.error('[prune] failed:', e)));
			ctx.waitUntil(pruneNotifications(env).catch((e) => console.error('[prune-notif] failed:', e)));
		}
		} else {
			// Pre-market warm — pre-warm Yahoo crumb FIRST so the first
			// user request doesn't stall on Yahoo homepage fetch.
			ctx.waitUntil(
				warmCrumb(env)
					.then(() => handleWarm(env))
					.catch((e) => console.error('[premarket-warm] failed:', e))
			);
		}
	}
};
