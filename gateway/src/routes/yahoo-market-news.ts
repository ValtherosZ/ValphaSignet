/**
 * `GET /news-yahoo?limit=15` — general market news from Yahoo's search
 * endpoint, with real article thumbnails. Served from Worker egress because
 * Yahoo challenges some datacenter IPs (Vercel serverless); the BFF blends
 * this into the market feed and falls back to its direct fetch when the
 * Worker is unreachable. Response is CDN-cacheable (s-maxage 300).
 */
import type { Env } from '../env';
import { fetchYahooMarketNews } from '../providers/yahoo';
import { kvGet, kvPut } from '../lib/kv-cache';

export async function handleYahooMarketNews(
	env: Env,
	search: URLSearchParams
): Promise<Response> {
	const limit = Math.min(parseInt(search.get('limit') || '15') || 15, 20);

	const kvKey = `news-y:${limit}`;
	const cached = await kvGet<unknown[]>(env, kvKey);
	if (cached) {
		return Response.json(cached, {
			headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' }
		});
	}

	const news = await fetchYahooMarketNews(limit);
	await kvPut(env, kvKey, news, 300).catch(() => {});
	return Response.json(news, {
		headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' }
	});
}
