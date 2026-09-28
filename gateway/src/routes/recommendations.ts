/**
 * `GET /recommendations/:symbol` — Finnhub stock recommendation consensus.
 *
 * Cached in API_CACHE for 6h. Budget-gated via FINNHUB_BUDGET DO.
 * Normalizes the Finnhub response into the same `RecommendationResponse`
 * shape the BFF previously returned, so the client API is unchanged.
 */
import type { Env, RecommendationResponse } from '../env';
import { withBudget } from '../providers/finnhub';
import { kvGet, kvPut } from '../lib/kv-cache';
import { consensusScore } from '../env';

const TTL_SECS = 6 * 60 * 60;
const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

const FINNHUB_TIMEOUT = 8_000;

export async function handleRecommendations(env: Env, symbolRaw: string): Promise<Response> {
	const symbol = symbolRaw.toUpperCase().trim();
	if (!/^[A-Z0-9.-]{1,10}$/.test(symbol)) {
		return Response.json({ symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null, trend: [] }, { status: 400 });
	}

	const kvKey = `recs:${symbol}`;
	const cached = await kvGet<RecommendationResponse>(env, kvKey);
	if (cached) {
		return Response.json(cached, { headers: CACHE_OK });
	}

	// No key configured: skip the budget DO (a 'demo'-token call is a
	// guaranteed 401 that still burns budget tokens for real callers).
	if (!env.FINNHUB_API_KEY) {
		return Response.json({ symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null, trend: [] }, { headers: CACHE_ERR });
	}

	const raw = await withBudget(env, async () => {
		const res = await fetch(
			`https://finnhub.io/api/v1/stock/recommendation?symbol=${encodeURIComponent(symbol)}&token=${env.FINNHUB_API_KEY}`,
			{ signal: AbortSignal.timeout(FINNHUB_TIMEOUT) }
		);
		if (!res.ok) return null;
		return res.json();
	}, 1_500);

	// raw === null = budget/timeout/upstream FAILURE: negative-cache briefly
	// (120s) instead of the old 15-min zeroed entry that blacked out a good
	// symbol through a transient Finnhub blip.
	if (raw === null) {
		const neg: RecommendationResponse = { symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null, trend: [] };
		await kvPut(env, kvKey, neg, 120);
		return Response.json(neg, { headers: CACHE_ERR });
	}

	const data = normalize(symbol, raw);

	if (data) {
		await kvPut(env, kvKey, data, TTL_SECS);
	} else {
		// 2xx-but-empty = genuinely unknown symbol — the 15-min zeroed cache
		// is CORRECT here (junk symbols must not hammer Finnhub).
		await kvPut(env, kvKey, { symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null, trend: [] }, 900);
	}

	if (!data) {
		return Response.json({ symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null, trend: [] }, { headers: CACHE_ERR });
	}
	return Response.json(data, { headers: CACHE_OK });
}

function normalize(symbol: string, raw: unknown): RecommendationResponse | null {
	if (!Array.isArray(raw) || raw.length === 0) return null;
	const latest = raw[0] as Record<string, unknown>;
	const strongBuy = Number(latest.strongBuy) || 0;
	const buy = Number(latest.buy) || 0;
	const hold = Number(latest.hold) || 0;
	const sell = Number(latest.sell) || 0;
	const strongSell = Number(latest.strongSell) || 0;

	const trend = (raw as Record<string, unknown>[])
		.map((m) => ({
			period: typeof m.period === 'string' ? m.period : '',
			score: consensusScore({
				strongBuy: Number(m.strongBuy) || 0,
				buy: Number(m.buy) || 0,
				hold: Number(m.hold) || 0,
				sell: Number(m.sell) || 0,
				strongSell: Number(m.strongSell) || 0
			}),
			total:
				(Number(m.strongBuy) || 0) +
				(Number(m.buy) || 0) +
				(Number(m.hold) || 0) +
				(Number(m.sell) || 0) +
				(Number(m.strongSell) || 0)
		}))
		.filter((m): m is { period: string; score: number; total: number } => m.period !== '' && m.score !== null)
		.reverse();

	return {
		symbol: symbol.toUpperCase(),
		period: typeof latest.period === 'string' ? latest.period : null,
		strongBuy,
		buy,
		hold,
		sell,
		strongSell,
		total: strongBuy + buy + hold + sell + strongSell,
		trend
	};
}
