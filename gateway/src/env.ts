/**
 * Worker bindings + shared wire types.
 *
 * Boundings are declared in `wrangler.jsonc` (root) and surface here as the
 * Hono `Bindings` generic so handlers get typed access to D1, the Finnhub
 * budget Durable Object, and config/secrets.
 */
export interface Env {
	/** D1 L2 cache (cached_quotes / cached_news / warm_runs). */
	DB: D1Database;
	/** KV namespace for Clerk FAPI response caching (environment, client). */
	CLERK_CACHE: KVNamespace;
	/** Global API response cache (recommendations, news, logoids, insights). */
	API_CACHE: KVNamespace;
	/** Cloudflare Workers AI — Llama 3.1 for fast in-app/email insights. */
	AI: Ai;
	/** Global Finnhub rate-limit / concurrency gate (single-shard DO). */
	FINNHUB_BUDGET: DurableObjectNamespace;
	/** Real-time trade fan-out — bridges Finnhub's WS to browser clients (single-shard DO). */
	FINNHUB_STREAM: DurableObjectNamespace;
	CRYPTO_STREAM: DurableObjectNamespace;
	/** Per-user rate limiter (Workers Rate Limiting API) — guards read endpoints against bursts. */
	RATE_LIMITER: RateLimit;
	/** Finnhub API token — server-side only (never shipped to the browser). */
	FINNHUB_API_KEY: string;
	/** Shared secret for BFF / cron callers. */
	INTERNAL_API_SECRET: string;
	/** Clerk JWKS URL, e.g. `https://<clerk-domain>/.well-known/jwks.json`. */
	CLERK_JWKS_URL: string;
	/** Expected `azp` (authorized party / origin) for Clerk session JWTs. */
	CLERK_AUTHORIZED_PARTY?: string;
	/** Allowed browser origin for CORS (the deployed SvelteKit site). */
	SITE_ORIGIN: string;
	/** Comma-separated Clerk user ids allowed to call admin test routes (optional). */
	ADMIN_USER_IDS?: string;
	/** Supabase project URL (e.g. `https://<ref>.supabase.co`) — for alert-rule evaluation. */
	SUPABASE_URL: string;
	/** Supabase service-role key — bypasses RLS for server-side alert evaluation. */
	SUPABASE_SERVICE_KEY: string;
	/** LINE Messaging API channel access token — for push notifications. */
	LINE_CHANNEL_ACCESS_TOKEN: string;
	/** WhatsApp Cloud API (Meta) System User token — for push notifications + verification codes. */
	WHATSAPP_ACCESS_TOKEN?: string;
	/** WhatsApp Cloud API phone number id (registered sender, WhatsApp → API Setup). */
	WHATSAPP_PHONE_NUMBER_ID?: string;
	/** OpenRouter API key — for Nemotron AI news analysis on big moves. */
	OPENROUTER_API_KEY: string;
	/** Resend API key — for email alert delivery. */
	RESEND_API_KEY: string;
	/** Verified Resend sender identity, e.g. "ValphaSignet Alerts <onboarding@resend.dev>" — must match a domain verified in Resend. */
	ALERT_EMAIL_FROM?: string;
	/** Clerk secret key — for resolving user email addresses. */
	CLERK_SECRET_KEY: string;
	/** Stripe secret key (live) — checkout/portal/webhook REST calls. */
	STRIPE_SECRET_KEY: string;
	/** Stripe webhook signing secret for the Worker endpoint. */
	STRIPE_WEBHOOK_SECRET: string;
	/** Stripe price ids (non-secret) — premium monthly/yearly (self-serve). */
	STRIPE_PRICE_PREMIUM_MONTHLY?: string;
	STRIPE_PRICE_PREMIUM_YEARLY?: string;
	/** Investor price ids (manual tier — only needed for webhook tier mapping). */
	STRIPE_PRICE_INVESTOR_MONTHLY?: string;
	STRIPE_PRICE_INVESTOR_YEARLY?: string;
	/** Sentry DSN (same project as the app) — SDK stays inert when unset. */
	SENTRY_DSN?: string;
	/** Vercel Cron secret — lets the Worker's tick drive the BFF
	 *  `/api/cron/evaluate-alerts` route every 10 min (Hobby Vercel only
	 *  allows daily crons; see lib/schedule.ts tickEvaluateAlerts). */
	CRON_SECRET?: string;
}

/** `cached_quotes` row (snake_case, matches the D1 schema and client wire shape). */
export interface CachedQuote {
	symbol: string;
	price: number;
	change: number;
	change_percent: number;
	high: number;
	low: number;
	open: number;
	previous_close: number;
	updated_at: string;
}

/** `GET /quotes/batch` response shared with the browser quote client. */
export interface QuoteBatchResponse {
	fresh: CachedQuote[];
	stale: CachedQuote[];
	missing: string[];
}

/** A unified market-news item (Finnhub `/news` shape, normalised). */
export interface NewsItem {
	headline: string;
	source: string;
	url: string;
	image: string;
	datetime: number | null;
	summary: string;
	related: string;
}

/** Weighted consensus score: Strong Sell=1 … Strong Buy=5. */
export function consensusScore(b: {
	strongBuy: number;
	buy: number;
	hold: number;
	sell: number;
	strongSell: number;
}): number | null {
	const total = b.strongBuy + b.buy + b.hold + b.sell + b.strongSell;
	if (total <= 0) return null;
	return (5 * b.strongBuy + 4 * b.buy + 3 * b.hold + 2 * b.sell + 1 * b.strongSell) / total;
}

/** Finnhub stock recommendation consensus (normalized). */
export interface RecommendationResponse {
	symbol: string;
	period: string | null;
	strongBuy: number;
	buy: number;
	hold: number;
	sell: number;
	strongSell: number;
	total: number;
	/** Monthly consensus trend (oldest→newest), score on the 1–5 scale. */
	trend?: { period: string; score: number; total: number }[];
}

/** Aggregated sector performance (from TradingView top-150 scan). */
export interface SectorAggregate {
	sector: string;
	avgChangePercent: number;
	avgPe: number | null;
	totalMarketCap: number;
	stockCount: number;
	topStocks: { symbol: string; name: string; changePercent: number }[];
}

/** Upcoming earnings calendar item (Finnhub normalized). */
export interface EarningsCalendarItem {
	symbol: string;
	name: string;
	date: string;
	time: 'BMO' | 'AMC' | null;
	epsEstimated: number | null;
	marketCap: number;
}

export interface WarmResult {
	ok: boolean;
	fresh: number;
	failed: number;
	ms: number;
	skipped?: boolean;
	reason?: string;
	error?: string;
}

/** Result of auth middleware — either an internal caller or a Clerk user. */
export type AuthContext =
	| { kind: 'internal' }
	| { kind: 'clerk'; sub: string };
