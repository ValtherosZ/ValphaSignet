/**
 * `GET /candles/:symbol?resolution=1d&from=...&to=...` — always-fresh OHLCV
 * from Finnhub, budget-gated, no caching (mirrors `engine/src/routes/candles.rs`).
 *
 * Note: Finnhub's free tier restricts historical candles on some plans; a
 * `null`/error response is surfaced as 502 so the client falls back.
 */
import type { Env } from '../env';
import { fetchCandles } from '../providers/finnhub';

export async function handleCandles(
	env: Env,
	symbol: string,
	search: URLSearchParams
): Promise<Response> {
	const resolution = search.get('resolution') || '1D';
	const to = Number(search.get('to')) || Math.floor(Date.now() / 1000);
	const from = Number(search.get('from')) || to - 365 * 86400;

	const candle = await fetchCandles(env, symbol.toUpperCase(), resolution, from, to);
	if (!candle) {
		return Response.json({ error: 'candles unavailable' }, { status: 502 });
	}
	return Response.json(candle);
}
