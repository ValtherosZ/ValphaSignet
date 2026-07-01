/**
 * Client for the Rust Axum engine.
 *
 * The engine runs as a Vercel Serverless Function mounted at `/engine` on the
 * SAME deployment as this SvelteKit BFF (the `vercel.json` rewrite sends
 * `/engine/*` to the Rust function). Server-side `fetch` requires an absolute
 * URL, so the base is resolved from `ENGINE_URL` → `PUBLIC_SITE_URL` → the
 * public production domain (see `ENGINE_BASE` below for why `VERCEL_URL` is
 * deliberately avoided).
 *
 * `ENGINE_URL` also serves as a local-dev override (e.g. against `vercel dev`
 * or a pinned remote instance). Methods return `null` when the engine is
 * unreachable or the internal secret is not configured, so callers fall back
 * to Yahoo / direct Finnhub transparently.
 */

const ENGINE_TIMEOUT = 5_000;

/**
 * Coerces a base URL to end with the `/engine` mount prefix. The engine
 * router is always nested at `/engine` (see `api/engine.rs`), so a bare-host
 * value like `https://app.vercel.app` must resolve to `https://app.vercel.app/engine`.
 * A value that already carries the suffix is returned untouched (no double-append).
 */
function withEnginePrefix(url: string): string {
	const trimmed = url.replace(/\/+$/, '');
	return trimmed.endsWith('/engine') ? trimmed : `${trimmed}/engine`;
}

// Internal calls must hit the PUBLIC production alias. The per-deployment
// VERCEL_URL sits behind Deployment Protection — a server-side fetch to it is
// redirected to Vercel SSO and never reaches the engine (see the matching
// workaround in src/routes/api/cron/evaluate-alerts/+server.ts). So we default
// to the public domain and allow overrides via env. `/engine` is appended if
// missing so a bare-host ENGINE_URL can't silently 404 the engine.
const ENGINE_BASE =
	process.env.ENGINE_URL ||
	process.env.PUBLIC_SITE_URL ||
	'https://valphasignet.vercel.app';

/**
 * Absolute base URL of the engine (guaranteed to end with `/engine`).
 */
export function engineUrl(): string {
	return withEnginePrefix(ENGINE_BASE);
}

export function engineSecret(): string | null {
	return process.env.INTERNAL_API_SECRET || null;
}

interface EngineQuote {
	symbol: string;
	price: number;
	change: number;
	change_percent: number;
	high: number;
	low: number;
	open: number;
	previous_close: number;
	updated_at?: string;
}

interface EngineCandle {
	date: string;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

/** Maps Yahoo-style range strings to a look-back in days. */
function rangeToDays(range: string): number {
	const map: Record<string, number> = {
		'1d': 1,
		'5d': 5,
		'1mo': 30,
		'3mo': 90,
		'6mo': 180,
		'1y': 365,
		'2y': 730,
		'5y': 1825,
		'10y': 3650,
		ytd: Math.ceil((Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86_400_000),
		max: 3650,
	};
	return map[range] ?? 365;
}

/** Maps Yahoo-style interval strings to Finnhub resolution codes. */
function intervalToResolution(interval: string): string {
	const map: Record<string, string> = {
		'1m': '1',
		'2m': '5',
		'5m': '5',
		'15m': '15',
		'30m': '60',
		'60m': '60',
		'1h': '60',
		'1d': 'D',
		'1wk': 'D',
		'1M': 'D',
	};
	return map[interval] ?? 'D';
}

/**
 * Fetch batch quotes from the engine's in-memory cache + Postgres.
 * Returns a Map keyed by symbol, or `null` if the engine is unavailable.
 */
export async function getEngineQuotes(
	symbols: string[],
): Promise<Map<string, EngineQuote> | null> {
	const base = engineUrl();
	const secret = engineSecret();
	if (!secret || symbols.length === 0) return null;

	try {
		const res = await fetch(
			`${base}/quotes/batch?symbols=${encodeURIComponent(symbols.join(','))}`,
			{
				headers: { Authorization: `Bearer ${secret}` },
				signal: AbortSignal.timeout(ENGINE_TIMEOUT),
			},
		);
		if (!res.ok) {
			console.warn(`[engine] /quotes returned ${res.status}`);
			return null;
		}
		// The engine returns { fresh: [...], stale: [...], missing: [...] },
		// each entry a quote carrying its own `symbol`. Flatten to a symbol-
		// keyed map; stale (last-known) first so fresh wins on collision.
		const data = (await res.json()) as {
			fresh?: EngineQuote[];
			stale?: EngineQuote[];
			missing?: string[];
		};
		const map = new Map<string, EngineQuote>();
		for (const q of data.stale ?? []) {
			if (q?.symbol) map.set(q.symbol, q);
		}
		for (const q of data.fresh ?? []) {
			if (q?.symbol) map.set(q.symbol, q);
		}
		return map;
	} catch (e: any) {
		console.warn('[engine] /quotes failed:', e?.message || e);
		return null;
	}
}

interface EngineCandleResponse {
	symbol: string;
	resolution: string;
	candles: Array<{
		timestamp: string;
		open: number;
		high: number;
		low: number;
		close: number;
		volume: number;
	}>;
}

/**
 * Fetch OHLCV candles from the engine.
 * Returns an array of candles, or `null` if the engine is unavailable.
 */
export async function getEngineCandles(
	symbol: string,
	range: string,
	interval = '1d',
): Promise<EngineCandle[] | null> {
	const base = engineUrl();
	const secret = engineSecret();
	if (!secret) return null;

	try {
		const resolution = intervalToResolution(interval);
		const to = Math.floor(Date.now() / 1000);
		const from = to - rangeToDays(range) * 86_400;
		const params = new URLSearchParams({
			resolution,
			from: String(from),
			to: String(to),
		});
		const res = await fetch(`${base}/candles/${encodeURIComponent(symbol)}?${params}`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(ENGINE_TIMEOUT),
		});
		if (!res.ok) {
			console.warn(`[engine] /candles returned ${res.status}`);
			return null;
		}
		const data = (await res.json()) as EngineCandleResponse;
		if (!data?.candles || !Array.isArray(data.candles)) return null;
		return data.candles.map((c) => ({
			date: c.timestamp.split('T')[0],
			open: c.open,
			high: c.high,
			low: c.low,
			close: c.close,
			volume: c.volume,
		}));
	} catch (e: any) {
		console.warn('[engine] /candles failed:', e?.message || e);
		return null;
	}
}

export type { EngineQuote, EngineCandle };
