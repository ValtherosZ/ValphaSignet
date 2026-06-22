/**
 * Client for the Rust Axum engine sidecar.
 *
 * All methods return `null` when the engine is unreachable or not configured,
 * so callers can fall back to Yahoo Finance / direct Finnhub transparently.
 */

const ENGINE_TIMEOUT = 5_000;

function engineUrl(): string | null {
	const url = process.env.ENGINE_URL;
	if (!url) return null;
	return url.replace(/\/$/, '');
}

function engineSecret(): string | null {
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

/**
 * Fetch batch quotes from the engine's in-memory cache + Postgres.
 * Returns a Map keyed by symbol, or `null` if the engine is unavailable.
 */
export async function getEngineQuotes(
	symbols: string[],
): Promise<Map<string, EngineQuote> | null> {
	const base = engineUrl();
	const secret = engineSecret();
	if (!base || !secret || symbols.length === 0) return null;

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
		const data = (await res.json()) as Record<string, EngineQuote>;
		const map = new Map<string, EngineQuote>();
		for (const [key, val] of Object.entries(data)) {
			if (key.startsWith('_')) continue;
			if (val && typeof val.price === 'number') {
				map.set(key, val);
			}
		}
		return map;
	} catch (e: any) {
		console.warn('[engine] /quotes failed:', e?.message || e);
		return null;
	}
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
	if (!base || !secret) return null;

	try {
		const params = new URLSearchParams({ symbol, range, interval });
		const res = await fetch(`${base}/candles?${params}`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(ENGINE_TIMEOUT),
		});
		if (!res.ok) {
			console.warn(`[engine] /candles returned ${res.status}`);
			return null;
		}
		const data = (await res.json()) as EngineCandle[];
		if (!Array.isArray(data)) return null;
		return data;
	} catch (e: any) {
		console.warn('[engine] /candles failed:', e?.message || e);
		return null;
	}
}

export type { EngineQuote, EngineCandle };
