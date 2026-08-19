import type { RequestHandler } from '@sveltejs/kit';
import { POLL } from '$lib/config/polling';
import { env } from '$env/dynamic/private';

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
}

function normalize(symbol: string, raw: unknown): RecommendationResponse | null {
	if (!Array.isArray(raw) || raw.length === 0) return null;
	// Finnhub returns periods newest-first; take the most recent.
	const latest = raw[0] as Record<string, unknown>;
	const strongBuy = Number(latest.strongBuy) || 0;
	const buy = Number(latest.buy) || 0;
	const hold = Number(latest.hold) || 0;
	const sell = Number(latest.sell) || 0;
	const strongSell = Number(latest.strongSell) || 0;
	return {
		symbol: symbol.toUpperCase(),
		period: typeof latest.period === 'string' ? latest.period : null,
		strongBuy,
		buy,
		hold,
		sell,
		strongSell,
		total: strongBuy + buy + hold + sell + strongSell,
	};
}

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	if (!symbol) {
		return Response.json({ error: 'Missing symbol' }, { status: 400 });
	}

	// 1. In-process cache — hot path, no I/O.
	const hit = cache.get(symbol);
	if (hit && Date.now() - hit.ts < CACHE_TTL) {
		return Response.json(hit.data ?? { symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null }, { status: 200, headers: hit.data ? CACHE_OK : CACHE_ERR });
	}

	// 2. Provider.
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
		return Response.json({ symbol, total: 0, strongBuy: 0, buy: 0, hold: 0, sell: 0, strongSell: 0, period: null });
	}
	return Response.json(data, { headers: CACHE_OK });
};
