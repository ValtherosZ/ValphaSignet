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
	const sym = symbol.toUpperCase();
	if (!/^[A-Z0-9.-]{1,10}$/.test(sym)) {
		return Response.json({ error: 'invalid symbol' }, { status: 400 });
	}
	// Whitelist resolution (also makes it injection-safe for the URL build).
	const ALLOWED_RESOLUTIONS = new Set(['1', '5', '15', '30', '60', 'D', 'W', 'M']);
	const resolution = ALLOWED_RESOLUTIONS.has(search.get('resolution') || '')
		? search.get('resolution')!
		: 'D';
	// Explicit finite + >0 check — `Number(x) || fallback` treats the legit `0` as falsy.
	const toNum = Number(search.get('to'));
	const to = Number.isFinite(toNum) && toNum > 0 ? toNum : Math.floor(Date.now() / 1000);
	const fromNum = Number(search.get('from'));
	const from = Number.isFinite(fromNum) && fromNum > 0 ? fromNum : to - 365 * 86400;

	const candle = await fetchCandles(env, sym, resolution, from, to);
	if (!candle) {
		return Response.json({ error: 'candles unavailable' }, { status: 502 });
	}
	return Response.json(candle);
}
