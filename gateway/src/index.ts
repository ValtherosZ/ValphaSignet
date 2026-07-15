/**
 * ValphaSignet edge gateway — Cloudflare Worker (TypeScript / Hono).
 *
 * Market-data fan-out for the app: quotes, candles, news, and the pre-open
 * warm. Replaces the Vercel Rust Lambda + BFF `/api/quotes` cascade for the
 * hot read paths. Auth is dual-mode (mirrors the engine): a Clerk RS256 JWT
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
import { handleHistory } from './routes/history';
import { handleEconomicCalendar } from './routes/economic-calendar';
import { handleNews } from './routes/news';
import { handleSectors } from './routes/sectors';
import { handleWarm } from './routes/warm';
import { handleAlertCheck } from './routes/alert-check';
import { handleEconomicCheck } from './routes/economic-check';
import { handleWsQuotes } from './routes/ws-quotes';
import { recordPricesToSupabase } from './lib/price-history';

// Re-export so wrangler can resolve the DO classes from the entry module.
export { FinnhubBudgetDO } from './finnhub-budget.do';
export { FinnhubStreamDO } from './finnhub-stream.do';

type AppEnv = { Bindings: Env; Variables: { auth: AuthContext } };
const app = new Hono<AppEnv>();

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
	const allow = requestOrigin && isAllowed(requestOrigin) ? requestOrigin : env.SITE_ORIGIN || '*';
	return {
		'Access-Control-Allow-Origin': allow,
		'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
		'Access-Control-Allow-Headers': 'Authorization, Content-Type',
		'Access-Control-Max-Age': '86400',
		Vary: 'Origin'
	};
}

/** Dual auth: internal secret OR verified Clerk JWT, else 401. */
const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
	const ctx = await resolveAuth(c.req.header('authorization'), c.env);
	if (!ctx) return c.text('Unauthorized', 401);
	c.set('auth', ctx);
	await next();
});

// --- health (no auth) ---
app.get('/healthz', (c) => c.text('ok'));

// --- real-time trade stream (WS upgrade; auth verified inside the handler) ---
// Hono can't short-circuit a 101 Upgrade through JSON middleware, so this raw
// handler runs before `requireAuth` and verifies the Clerk JWT itself.
app.all('/ws/quotes', (c) => handleWsQuotes(c.env, new URL(c.req.url), c.req.raw));

// --- market-data (authed) ---
app.get('/quotes/batch', requireAuth, (c) => handleQuotesBatch(c.env, c.req.query('symbols') ?? ''));
app.get('/candles/:symbol', requireAuth, (c) =>
	handleCandles(c.env, c.req.param('symbol'), new URL(c.req.url).searchParams)
);
app.get('/history/:symbol', requireAuth, (c) =>
	handleHistory(c.env, c.req.param('symbol'), new URL(c.req.url).searchParams)
);
app.get('/news', requireAuth, (c) => handleNews(c.env, new URL(c.req.url).searchParams));
app.get('/sectors', requireAuth, (c) => handleSectors(c.env));
app.get('/economic-calendar', requireAuth, (c) =>
	handleEconomicCalendar(c.env, new URL(c.req.url).searchParams)
);

// --- cron (internal secret via requireAuth) ---
app.post('/cron/warm', requireAuth, (c) => handleWarm(c.env));
app.post('/cron/alert-check', requireAuth, (c) => handleAlertCheck(c.env, true));

// Operator force-refresh (ignores market hours) — backs the dashboard
// "Refresh data" button via the BFF `/api/warm/trigger` proxy.
app.post('/admin/refresh', requireAuth, (c) => handleWarm(c.env, true));

// --- test: send a random economic LINE push ---
app.post('/test/eco-line', requireAuth, async (c) => {
	const { analyzeEconomicImpact } = await import('./lib/economic-ai');
	const { sendEconomicLineAlert } = await import('./lib/line-push');
	const { getLineLinkedUsers } = await import('./lib/supabase-rest');

	const event = await c.req.json();
	if (!event || !event.title || !event.currency) {
		return c.json({ error: 'Missing event data' }, 400);
	}

	const insight = await analyzeEconomicImpact(c.env, event);

	const lineUsers = await getLineLinkedUsers(c.env);
	let lineSent = false;
	for (const [, lineId] of lineUsers) {
		lineSent = await sendEconomicLineAlert(c.env, lineId, event, insight);
	}

	return c.json({
		event: { title: event.title, currency: event.currency, impact: event.impact, forecast: event.forecast, previous: event.previous },
		aiInsight: insight,
		lineUsers: lineUsers.size,
		lineSent,
		timestamp: new Date().toISOString()
	});
});

/**
 * Worker entry. Cron Triggers invoke `scheduled` (not `fetch`), so the
 * handlers are wired here directly — they bypass HTTP auth since the platform
 * is the caller.
 *
 * Two cron triggers (see wrangler.jsonc):
 *   - `25 13 * * 1-5`  pre-market warm     → handleWarm
 *   - every-5-min       alert evaluation   → handleAlertCheck
 *
 * The `.cron` string on the controller routes each invocation to its handler.
 * When Supabase secrets aren't configured yet, alert-check self-skips.
 */
export default {
	fetch: (req: Request, env: Env, ctx: ExecutionContext) => app.fetch(req, env, ctx),
	async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
		if (controller.cron === '* * * * *') {
			// Warm quotes FIRST (fetch from Finnhub → write D1), THEN evaluate
			// alerts against fresh data. Chained to guarantee ordering — the
			// alert checker's 90s freshness filter would skip everything if the
			// warm hadn't completed yet.
			ctx.waitUntil(
				handleWarm(env).then(() => handleAlertCheck(env))
			);
			// Keep the Vercel serverless function warm (prevents 1-3s cold
			// starts on Hobby plan). Fire-and-forget — never blocks the cron.
			ctx.waitUntil(
				fetch('https://www.valphasignet.xyz/api/health')
					.catch(() => {})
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
		} else {
			// Pre-market warm (default + fallback for any other schedule).
			ctx.waitUntil(handleWarm(env));
		}
	}
};
