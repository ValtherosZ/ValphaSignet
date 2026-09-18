import type { RequestHandler } from '@sveltejs/kit';
import { POLL } from '$lib/config/polling';
import { env } from '$env/dynamic/private';
import { getWorkerRecommendations, workerConfigured } from '$lib/server/worker';

const CACHE_TTL = POLL.news;
const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

interface CacheEntry {
	data: RecommendationResponse | null;
	ts: number;
}

const cache = new Map<string, CacheEntry>();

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

/** Weighted consensus score: Strong Sell=1 … Strong Buy=5. */
function consensusScore(b: {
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

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	if (!symbol) {
		return Response.json({ error: 'Missing symbol' }, { status: 400 });
	}

	// 1. Worker gateway (API_CACHE → Finnhub, budget-gated).
	if (workerConfigured()) {
		const workerData = await getWorkerRecommendations(symbol);
		if (workerData) {
			if (workerData.total > 0) {
				return Response.json(workerData, { headers: CACHE_OK });
			}
			return Response.json(workerData, { headers: CACHE_ERR });
		}
		// Worker unreachable → fall through to direct path
	}

	// 2. In-process cache — hot path, no I/O.
	const hit = cache.get(symbol);
	if (hit && Date.now() - hit.ts < CACHE_TTL) {
		return Response.json(hit.data ?? { symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null, trend: [] }, { status: 200, headers: hit.data ? CACHE_OK : CACHE_ERR });
	}

	// 3. Provider.
	const FINNHUB_KEY = env.FINNHUB_API_KEY || 'demo';
	const res = await fetch(
		`https://finnhub.io/api/v1/stock/recommendation?symbol=${encodeURIComponent(symbol)}&token=${FINNHUB_KEY}`
	);

	if (!res.ok) {
		return Response.json({ error: 'Failed to fetch recommendations' }, { status: 502, headers: CACHE_ERR });
	}

	const data = normalize(symbol, await res.json());

	cache.set(symbol, { data, ts: Date.now() });

	if (!data) {
		return Response.json({ symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null, trend: [] });
	}
	return Response.json(data, { headers: CACHE_OK });
};
