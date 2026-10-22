/**
 * `GET /search/:q?limit=10` — Yahoo symbol search (quotes only), KV-cached
 * for a minute (the KV minimum TTL). Served from Worker egress because Yahoo
 * challenges some datacenter IPs (Vercel serverless). The BFF blends this
 * into `/api/screener` search results for international/ETF/index coverage
 * the TradingView US scanner can't see; on failure the BFF falls back to
 * TradingView-only. Response is CDN-cacheable (s-maxage 60).
 */
import type { Env } from '../env';
import { fetchYahooSearch } from '../providers/yahoo';
import { kvGet, kvPut } from '../lib/kv-cache';

const CACHE_HEADERS = {
	'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120'
};

export async function handleSearch(
	env: Env,
	qRaw: string,
	search: URLSearchParams
): Promise<Response> {
	// Hono hands `c.req.param` values over URL-decoded; just bound the length.
	const q = (qRaw || '').trim().slice(0, 64);
	if (!q) return Response.json([], { headers: CACHE_HEADERS });

	const limit = Math.min(parseInt(search.get('limit') || '10') || 10, 20);

	const kvKey = `search:${q.toLowerCase()}:${limit}`;
	const cached = await kvGet<unknown[]>(env, kvKey);
	if (cached) {
		return Response.json(cached, {
			headers: { ...CACHE_HEADERS, 'x-kv-cache': 'HIT' }
		});
	}

	const results = await fetchYahooSearch(env, q, limit);
	await kvPut(env, kvKey, results, 180).catch(() => {});
	return Response.json(results, { headers: CACHE_HEADERS });
}
