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
import * as Sentry from '@sentry/cloudflare';
import type { AuthContext, Env } from './env';
import { resolveAuth } from './auth';
import {
	tickWarmAndAlerts,
	tickKeepVercelWarm,
	tickRecordPrices,
	tickEconomicCheck,
	tickEvaluateAlerts,
	tickWarmHistory,
	tickDailyPrune,
	tickDigestCatchup,
	tickQuotaGuard,
	checkAlertChainStall,
	isPriceRecordWindow,
	isEconomicWindow,
	isHistoryWarmWindow,
	isDailyPruneWindow,
	isDigestCatchupWindow,
	isQuotaGuardWindow,
	isKeepWarmWindow
} from './lib/schedule';
import { unauthorized, rateLimited, clerkOnly, internalOnly, adminOnly, premiumOnly, limitIp } from './lib/http';
import { handleQuotesBatch } from './routes/quotes';
import { handleCandles } from './routes/candles';
import { handleHistory, warmHistory } from './routes/history';
import { handleEconomicCalendar } from './routes/economic-calendar';
import { handleNews } from './routes/news';
import { handleSymbolNews } from './routes/symbol-news';
import { handleYahooMarketNews } from './routes/yahoo-market-news';
import { handleSearch } from './routes/search';
import { handleFxLatest } from './routes/fx';
import { handleSectors } from './routes/sectors';
import { handleWarm } from './routes/warm';
import { handleWsQuotes } from './routes/ws-quotes';
import { handleWsCrypto } from './routes/ws-crypto';
import { handleClerkProxy } from './routes/clerk-proxy';
import { handleSentryTunnel } from './routes/sentry-tunnel';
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
import { handleFilings } from './routes/filings';
import { handleRecommendations } from './routes/recommendations';
import { handleEarningsCalendar } from './routes/earnings-calendar';
import { handleEarningsInsight } from './routes/earnings-insight';
import { handleAnalystInsight } from './routes/analyst-insight';
import { handleAuthToken } from './routes/auth-token';
import { handleTestLine } from './routes/test-line';
import { handleTestLineAi } from './routes/test-line-ai';
import { handleTestEmail } from './routes/test-email';
import { handleOpsStats } from './routes/ops-stats';
import { handlePurgeUser } from './routes/purge-user';
import { handleAlertCheck } from './routes/alert-check';
import { handleStripeCheckout, handleStripePortal, handleStripeWebhook } from './routes/stripe';
import { handleSubscription, handleTrades, handleAssets, handleNotificationPreferences } from './routes/user-data';

// Re-export so wrangler can resolve the DO classes from the entry module.
export { FinnhubBudgetDO } from './finnhub-budget.do';
export { FinnhubStreamDO } from './finnhub-stream.do';
export { CryptoStreamDO } from './crypto-stream.do';

type AppEnv = { Bindings: Env; Variables: { auth: AuthContext; clerkSub: string } };
export type { AppEnv };
const app = new Hono<AppEnv>();

app.onError((err, c) => {
	// Hono swallows handler errors here, so this (not the withSentry wrapper)
	// is the capture point that actually sees fetch-path failures. No-op
	// unless Sentry is initialized (SENTRY_DSN set).
	Sentry.captureException(err);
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

/**
 * Dual auth: internal secret OR verified Clerk JWT, else 401.
 *
 * 401, not 403: no valid credential was presented (missing, expired, unknown).
 * The client runs its session-expiry recovery on 401 only, so an expired JWT
 * answered with 403 never triggered it — the tab just kept failing until a
 * full reload. Permission failures (wrong kind of caller, plan too low) stay
 * on 403 in the guards.
 */
const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
	const ctx = await resolveAuth(c.req.header('authorization'), c.env);
	if (!ctx) return unauthorized();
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
				return rateLimited();
			}
		} catch (e) {
			console.error('[ratelimit] binding failed, failing open:', e instanceof Error ? e.message : e);
			// Degraded-but-handled: warning, not error (a platform blip here must
			// be visible without paging anyone). No-op unless Sentry initialized.
			Sentry.captureMessage('Rate-limiter binding failed — failing open', 'warning');
		}
	}

	await next();
});

// --- health (no auth) ---
app.get('/healthz', (c) => c.text('ok'));

// --- FX reference rates (public; Frankfurter/ECB, KV + edge cached) ---
// Per-IP limited: workers.dev responses aren't CDN-cached, so every hit is a
// KV read — an unthrottled scrape is a KV-cost vector. FAIL-OPEN (limitIp).
app.get('/fx/latest', async (c) => {
	const limited = await limitIp(c.env, c.req.raw, 'fx');
	if (limited) return limited;
	return handleFxLatest(c.env);
});

// --- app token exchange (Clerk JWT → 15-min app token) ---
// Rate-limited per client IP: every call does an RSA verify + potential JWKS
// refresh, so an unthrottled endpoint is a cheap CPU-DoS vector.
// FAIL-OPEN on binding errors (same rationale as requireAuth).
app.post('/auth/token', async (c) => {
	const ip = c.req.header('cf-connecting-ip') || 'unknown';
	try {
		const { success } = await c.env.RATE_LIMITER.limit({ key: `ip:${ip}` });
		if (!success) return rateLimited();
	} catch (e) {
		console.error('[ratelimit] binding failed, failing open:', e instanceof Error ? e.message : e);
	}
	const auth = c.req.header('authorization');
	return handleAuthToken(c.env, auth);
});

// --- Clerk FAPI caching proxy (no auth — public pass-through with KV cache) ---
// GETs stay unlimited (clerk-js boot reads environment/client heavily and
// both are KV/L1-cached); MUTATIONS relay to Clerk FAPI uncached, so they
// are per-IP limited — an unthrottled flood would burn subrequests and get
// the shared egress IP throttled by Clerk for every user.
app.all('/clerk-api/*', async (c) => {
	if (c.req.method !== 'GET') {
		const limited = await limitIp(c.env, c.req.raw, 'clerk-api');
		if (limited) return limited;
	}
	return handleClerkProxy(c.env, new URL(c.req.url), c.req.raw);
});

// --- Sentry ingest relay (no auth — host-allowlisted, IP rate-limited) ---
// The browser SDK POSTs envelopes here (see hooks.client.ts `tunnel`), so
// client telemetry rides the Worker edge instead of *.ingest.sentry.io
// (CSP + ad-blocker immunity, no Vercel function per error). The handler
// only ever relays to Sentry ingest hosts (envelope-embedded DSN). Rate
// limit per IP, FAIL-OPEN on binding errors (same rationale as /auth/token).
app.post('/sentry-envelope', async (c) => {
	const ip = c.req.header('cf-connecting-ip') || 'unknown';
	try {
		const { success } = await c.env.RATE_LIMITER.limit({ key: `sentry:${ip}` });
		if (!success) return rateLimited();
	} catch (e) {
		console.error('[ratelimit] binding failed, failing open:', e instanceof Error ? e.message : e);
	}
	return handleSentryTunnel(c.req.raw);
});

// --- real-time trade stream (WS upgrade; auth verified inside the handler) ---
// Hono can't short-circuit a 101 Upgrade through JSON middleware, so this raw
// handler runs before `requireAuth` and verifies the Clerk JWT itself.
app.all('/ws/quotes', (c) => handleWsQuotes(c.env, new URL(c.req.url), c.req.raw));

// --- real-time CRYPTO trade stream (Coinbase ticker bridge; same auth model)
app.all('/ws/crypto', (c) => handleWsCrypto(c.env, new URL(c.req.url), c.req.raw));

// --- market-data (authed) ---
app.get('/quotes/batch', requireAuth, (c) => handleQuotesBatch(c.env, c.req.query('symbols') ?? '', c.executionCtx));
app.get('/candles/:symbol', requireAuth, (c) =>
	handleCandles(c.env, c.req.param('symbol'), new URL(c.req.url).searchParams)
);
app.get('/history/:symbol', requireAuth, (c) =>
	handleHistory(c.env, c.req.param('symbol'), new URL(c.req.url).searchParams, c.executionCtx)
);
app.get('/news', requireAuth, (c) => handleNews(c.env, new URL(c.req.url).searchParams, c.executionCtx));
app.get('/news/:symbol', requireAuth, (c) => handleSymbolNews(c.env, c.req.param('symbol'), c.executionCtx));
app.get('/news-yahoo', requireAuth, (c) => handleYahooMarketNews(c.env, new URL(c.req.url).searchParams));
app.get('/search/:q', requireAuth, (c) =>
	handleSearch(c.env, c.req.param('q'), new URL(c.req.url).searchParams)
);
app.get('/sectors', requireAuth, (c) => handleSectors(c.env, c.executionCtx));
app.get('/economic-calendar', requireAuth, (c) =>
	handleEconomicCalendar(c.env, new URL(c.req.url).searchParams)
);
app.get('/daily-insight', requireAuth, (c) => handleDailyInsight(c.env));
app.get('/logoid/:symbol', requireAuth, (c) => handleLogoid(c.env, c.req.param('symbol')));
	app.get('/recommendations/:symbol', requireAuth, (c) => handleRecommendations(c.env, c.req.param('symbol')));
	app.get('/earnings-calendar', requireAuth, (c) => handleEarningsCalendar(c.env, new URL(c.req.url).searchParams));
	app.get('/filings/:symbol', requireAuth, (c) => handleFilings(c.env, c.req.param('symbol'), new URL(c.req.url).searchParams));
	app.get('/earnings-insight', requireAuth, premiumOnly, (c) => handleEarningsInsight(c.env, new URL(c.req.url).searchParams));
	app.get('/analyst-insight', requireAuth, premiumOnly, (c) => handleAnalystInsight(c.env, new URL(c.req.url).searchParams));

	// --- LINE delivery test (admin) ---
	// Sends sample Flex Bubble + economic + text messages to all LINE-linked
	// users so you can verify the push pipeline end-to-end. Admin-only
	// (internal secret OR ADMIN_USER_IDS) — an ordinary signed-in user must
	// not be able to push to every LINE-linked account.
	app.get('/test-line', requireAuth, adminOnly, (c) => handleTestLine(c.env));

	// --- LINE AI-insight test (admin) ---
	// Exercises the REAL alert-check AI path on demand: D1 quote → Finnhub
	// news → Nemotron/OpenRouter insight → production LINE Flex bubble.
	// `symbol=` (default NVDA), optional `userId=` to target one user.
	app.get('/test-line-ai', requireAuth, adminOnly, (c) =>
		handleTestLineAi(c.env, new URL(c.req.url).searchParams)
	);

	// --- Email delivery test (admin) ---
	// Sends a sample alert email (with the new logo header) to a
	// specified address (`?to=...`) or to all email-opted-in users.
	app.get('/test-email', requireAuth, adminOnly, (c) =>
		handleTestEmail(c.env, new URL(c.req.url).searchParams)
	);

	// --- Ops dashboard stats (admin) ---
	// Read-only launch-capacity + pipeline-health metrics (warm heartbeat,
	// quotes freshness, cron-stamp ages, AI insight counts) for /ops.
	app.get('/ops-stats', requireAuth, adminOnly, (c) => handleOpsStats(c.env));

	// --- Account deletion D1 purge (internal-only) ---
	// Called by the BFF /api/account/delete flow with the shared secret.
	app.post('/admin/purge-user', requireAuth, internalOnly, (c) =>
		handlePurgeUser(c.env, c.req.raw)
	);

// User-scoped reads fronted by the Worker (no Vercel cold start). Auth via
// Clerk JWT → sub is the Supabase user_id. Writes stay on the Vercel BFF.
app.get('/notifications', requireAuth, clerkOnly, (c) =>
	handleNotifications(c.env, c.get('clerkSub'), new URL(c.req.url))
);
app.get('/watchlist', requireAuth, clerkOnly, (c) =>
	handleWatchlist(c.env, c.get('clerkSub'))
);

// Watchlist + alert-rule WRITES on the Worker (Phase 2 of the BFF migration):
// same validation, tier limits, and semantics as the BFF routes they mirror.
// Clerk-only — the internal secret must not mutate user data.
app.post('/watchlist', requireAuth, clerkOnly, (c) =>
	handleWatchlistAdd(c.env, c.get('clerkSub'), c.req.raw)
);
app.delete('/watchlist', requireAuth, clerkOnly, (c) =>
	handleWatchlistRemove(c.env, c.get('clerkSub'), new URL(c.req.url))
);
app.patch('/watchlist', requireAuth, clerkOnly, (c) =>
	handleWatchlistPatch(c.env, c.get('clerkSub'), c.req.raw)
);

app.get('/alert-rules', requireAuth, clerkOnly, (c) =>
	handleAlertRulesList(c.env, c.get('clerkSub'))
);
app.post('/alert-rules', requireAuth, clerkOnly, (c) =>
	handleAlertRuleCreate(c.env, c.get('clerkSub'), c.req.raw)
);
app.put('/alert-rules', requireAuth, clerkOnly, (c) =>
	handleAlertRuleUpdate(c.env, c.get('clerkSub'), c.req.raw)
);
app.delete('/alert-rules', requireAuth, clerkOnly, (c) =>
	handleAlertRuleDelete(c.env, c.get('clerkSub'), new URL(c.req.url))
);

// Hot per-user reads fronted by the Worker (no Vercel cold start) — same
// responses as the BFF routes they mirror. Clerk-only: the internal secret
// must not read arbitrary users' data.
app.get('/subscription', requireAuth, clerkOnly, (c) =>
	handleSubscription(c.env, c.get('clerkSub'))
);
app.get('/trades', requireAuth, clerkOnly, (c) =>
	handleTrades(c.env, c.get('clerkSub'), new URL(c.req.url))
);
// /equity was sunset (PR #74 moved analytics to the BFF digest endpoint).
app.get('/assets', requireAuth, clerkOnly, (c) =>
	handleAssets(c.env, c.get('clerkSub'), new URL(c.req.url), c.executionCtx)
);
app.get('/notification-preferences', requireAuth, clerkOnly, (c) =>
	handleNotificationPreferences(c.env, c.get('clerkSub'))
);

// --- Stripe BFF (checkout / portal / webhook) ---------------------------
// Webhook first: it's public but Stripe-signature-verified (raw body), so it
// bypasses requireAuth like /clerk-api and /ws/quotes.
app.post('/stripe/webhook', (c) => handleStripeWebhook(c.env, c.req.raw));
app.post('/stripe/checkout', requireAuth, clerkOnly, (c) =>
	handleStripeCheckout(c.env, c.get('clerkSub'), c.req.raw)
);
app.post('/stripe/portal', requireAuth, clerkOnly, (c) =>
	handleStripePortal(c.env, c.get('clerkSub'))
);

// --- cron + operator refresh (internal secret ONLY) ---
// internalOnly is mandatory here: /cron/alert-check runs with force=true and
// /admin/refresh bypasses the market-hours gate, so a plain Clerk JWT must
// never trigger them (a signed-in user could fire user-wide LINE/email pushes
// outside market hours). The BFF proxies these with INTERNAL_API_SECRET.
app.post('/cron/warm', requireAuth, internalOnly, (c) => handleWarm(c.env));
app.post('/cron/alert-check', requireAuth, internalOnly, (c) => handleAlertCheck(c.env, true));

// Operator force-refresh (ignores market hours) — backs the dashboard
// "Refresh data" button via the BFF `/api/warm/trigger` proxy.
app.post('/admin/refresh', requireAuth, internalOnly, (c) => handleWarm(c.env, true));



// Demand-warm throttle. Two layers:
//   1. per-isolate in-memory gate (free, sub-ns) bounds how often THIS isolate
//      even considers a warm — see fetch();
//   2. a KV lock (API_CACHE, TTL = gap) dedupes ACROSS isolates. Previously the
//      in-memory gate alone meant every concurrent isolate fired its own warm
//      (observed: 12 runs in 97s) — wasted Yahoo fetches + D1 writes.
let lastDemandWarmAt = 0;
const DEMAND_WARM_GAP_MS = 300_000;
const DEMAND_WARM_LOCK_KEY = 'demand-warm/lock';

/** Try to acquire the cross-isolate demand-warm lock, then warm if won. */
async function demandWarm(env: Env): Promise<void> {
	try {
		const locked = await env.API_CACHE.get(DEMAND_WARM_LOCK_KEY);
		if (locked !== null) return; // another isolate warmed recently
	} catch {
		// KV blip — behave like the old per-isolate-only gate (warm anyway).
	}
	await env.API_CACHE.put(DEMAND_WARM_LOCK_KEY, '1', {
		expirationTtl: Math.floor(DEMAND_WARM_GAP_MS / 1000)
	}).catch(() => {});
	await handleWarm(env).catch((e) => {
		console.error('[demand-warm] failed:', e);
		Sentry.captureException(e); // stack + breadcrumbs; no-op unless initialized
	});
	// This path only runs when the every-minute cron has been quiet for
	// DEMAND_WARM_GAP_MS. If the alert chain's heartbeat is much older than
	// that, the cron has stalled: the warm above just refreshed the quotes,
	// but alerts are not being evaluated. Tell the owner (once an hour).
	await checkAlertChainStall(env).catch(() => {});
}

/**
  * Worker entry. Cron Triggers invoke `scheduled` (not `fetch`), so the
  * handlers are wired here directly — they bypass HTTP auth since the platform
  * is the caller.
  *
  * One cron trigger (`* * * * *`, see wrangler.jsonc). Each minute:
  *   - Core chain (every tick): handleWarm → handleAlertCheck. Alert-check
  *     self-skips stock rules when the market is closed.
  *   - Alert-email driver (every tick, self-gated to ~10 min): ping the BFF
  *     evaluate-alerts route. One bounded fetch — stays a sibling.
  *   - Exclusive heavy slot (AT MOST ONE per tick): prune > economic >
  *     history > prices > keep-warm, by priority. Stacking several of these
  *     with the core chain in one invocation was the "Exceeded CPU Limit"
  *     kill pattern on the free plan (a tick's concurrent waitUntil tasks
  *     share one CPU budget). A deferred job self-heals: each is KV-stamp
  *     deduped and its widened window re-admits a later tick.
  *
  * The `.cron` string on the controller routes each invocation to its handler.
  */
const worker = {
	fetch: (req: Request, env: Env, ctx: ExecutionContext) => {
		// Demand-warm: if this isolate hasn't triggered a warm in 2 min, race
		// for the cross-isolate KV lock and warm if won. handleWarm reads fresh
		// quotes first and only fetches stale/missing symbols, so this is a
		// near-no-op when the every-minute cron is healthy (everything fresh ->
		// skips L3). It only does real work — and recovers freshness — when the
		// Cloudflare cron trigger has stalled (observed periodically on the
		// free plan). Cheap gate (a Date check); the lock check + warm are
		// non-blocking via waitUntil.
		//
		// PATH GATE: auth-critical routes are exempt. A warm shares its
		// invocation's free-plan subrequest budget with the handler — during a
		// Finnhub retry storm (2026-09-25 incident) a piggybacked warm could
		// starve the routes that authenticate everything: the Clerk FAPI proxy
		// (clerk-js breaks → "Loading live prices…" dashboard freeze), the WS
		// upgrades (live streams drop), and the Stripe webhooks.
		//
		// `/quotes/batch` is deliberately NOT exempt anymore: a cold first
		// visit used to leave its own symbols un-warmed (the every-minute
		// cron only covers held/alert symbols), so the first user request
		// repeated all-`missing` until budget refill. The demand-warm is
		// safely bounded here — per-isolate 2-min gate + cross-isolate KV
		// lock, and handleWarm reads fresh rows first (near-no-op when the
		// cron is healthy; it only fetches stale/missing symbols), so the
		// subrequest fan-out only happens exactly when the batch needs it.
		// `/assets` stays exempt (it embeds its own quote cascade internally
		// — same batch budget — see routes/quotes.ts BATCH_L1_LIMIT).
		const path = new URL(req.url).pathname;
		const isAuthCritical =
			path.startsWith('/clerk-api') ||
			path.startsWith('/ws/') ||
			path.startsWith('/auth/token') ||
			path.startsWith('/assets') ||
			path.startsWith('/stripe/');
		const now = Date.now();
		if (!isAuthCritical && now - lastDemandWarmAt > DEMAND_WARM_GAP_MS) {
			lastDemandWarmAt = now;
			ctx.waitUntil(demandWarm(env));
		}
		return app.fetch(req, env, ctx);
	},
	async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
		if (controller.cron === '* * * * *') {
			// Core chain — every minute, alone in its budget except the cheap
			// evaluate-alerts ping.
			ctx.waitUntil(tickWarmAndAlerts(env));
			ctx.waitUntil(tickEvaluateAlerts(env));
			// Exclusive heavy slot — at most ONE auxiliary job per tick
			// (free-plan CPU/subrequest budget: the previous unconditional
			// stacking of keep-warm + price-record + economic + history in
			// one invocation killed the tick mid-flight with "Exceeded CPU
			// Limit", taking warm, alert evaluation and the alert-email ping
			// down with it). Priority: prune > economic > history > prices >
			// keep-warm; deferred jobs catch up on a later tick via their KV
			// stamps + widened windows.
			const now = new Date();
			if (isDailyPruneWindow(now)) {
				ctx.waitUntil(tickDailyPrune(env));
			} else if (isEconomicWindow(now)) {
				ctx.waitUntil(tickEconomicCheck(env));
			} else if (isDigestCatchupWindow(now)) {
				ctx.waitUntil(tickDigestCatchup(env));
			} else if (isQuotaGuardWindow(now)) {
				ctx.waitUntil(tickQuotaGuard(env));
			} else if (isHistoryWarmWindow(now)) {
				ctx.waitUntil(tickWarmHistory(env));
			} else if (isPriceRecordWindow(now)) {
				ctx.waitUntil(tickRecordPrices(env));
			} else if (isKeepWarmWindow(now) && now.getUTCMinutes() % 5 === 3) {
				ctx.waitUntil(tickKeepVercelWarm(env));
			}
		}
		// (The former 13:25 pre-market cron was removed: the every-minute cron
		// already runs handleWarm continuously, so 13:25 double-fired a second
		// concurrent warm (KV-lock-free path), and its fixed UTC time drifted
		// off the 9:25 ET pre-open window every winter anyway. warmCrumb stays
		// covered by tickWarmHistory every 15 min.)
	}
};

/**
 * Sentry error reporting (INFRA parity with the app's SDK activation).
 * `withSentry` wraps the fetch handler (spans + uncaught capture); cron ticks
 * swallow their own errors by contract, so those are captured explicitly in
 * `lib/schedule.ts` and `app.onError`. Returning `undefined` from the options
 * callback keeps the SDK fully inert when SENTRY_DSN is unset (zero network,
 * zero cost — same gating as the app's init).
 */
export default Sentry.withSentry(
	(env: Env) =>
		env.SENTRY_DSN
			? {
					dsn: env.SENTRY_DSN,
					tracesSampleRate: 0.1,
					environment: 'production',
					// Deploy attribution (WRAP-S1): `unreleased` marks local/unattributed
					// deploys — the release is stamped per-deploy via wrangler `define`
					// (see wrangler.jsonc + AGENTS.md deploy command).
					release: __GATEWAY_RELEASE__ === 'unreleased' ? undefined : __GATEWAY_RELEASE__,
					initialScope: { tags: { component: 'gateway' } }
				}
			: undefined,
	worker
);
