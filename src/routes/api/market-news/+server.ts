import type { RequestHandler } from '@sveltejs/kit';
import { POLL } from '$lib/config/polling';
import { getCachedNews, upsertCachedNews } from '$lib/db/cached-news';

const CACHE_TTL = POLL.news;
const CACHE_OK = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };
let cache: { data: any[]; ts: number } | null = null;

function mapFinnhub(raw: any[]): Record<string, unknown>[] {
	return raw.map((n) => ({
		headline: n.headline || '',
		source: n.source || '',
		url: n.url || '',
		image: n.image || '',
		datetime: n.datetime,
		summary: n.summary || '',
		related: n.related || '',
	}));
}

export const GET: RequestHandler = async ({ url }) => {
	const limit = Math.min(parseInt(url.searchParams.get('limit') || '15') || 15, 30);

	// 1. In-process cache — hot path, no I/O.
	if (cache && Date.now() - cache.ts < CACHE_TTL) {
		const cached = cache.data.slice(0, limit);
		return Response.json(cached, { headers: cached.length > 0 ? CACHE_OK : CACHE_ERR });
	}

	// 2. Persistent cache — survives serverless cold starts (warmed by cron + read-through writes).
	const persisted = await getCachedNews('general', CACHE_TTL).catch(() => null);
	if (persisted && persisted.length > 0) {
		cache = { data: persisted, ts: Date.now() };
		return Response.json(persisted.slice(0, limit), { headers: CACHE_OK });
	}

	// 3. Provider fallback.
	const FINNHUB_KEY = process.env.FINNHUB_API_KEY || 'demo';
	const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${FINNHUB_KEY}`);

	if (!res.ok) return Response.json({ error: 'Failed to fetch market news' }, { status: 502, headers: CACHE_ERR });

	const raw = await res.json();
	const items = mapFinnhub(Array.isArray(raw) ? raw : []);

	// Write-through so the next cold instance finds a fresh row.
	cache = { data: items, ts: Date.now() };
	await upsertCachedNews('general', items).catch(() => {});
	const sliced = items.slice(0, limit);
	return Response.json(sliced, { headers: sliced.length > 0 ? CACHE_OK : CACHE_ERR });
};

