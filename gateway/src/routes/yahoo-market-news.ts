/**
 * `GET /news-yahoo?limit=15` — general market news from Yahoo's search
 * endpoint, with real article thumbnails. Served from Worker egress because
 * Yahoo challenges some datacenter IPs (Vercel serverless); the BFF blends
 * this into the market feed and falls back to its direct fetch when the
 * Worker is unreachable. Response is CDN-cacheable (s-maxage 300).
 */
import type { Env } from '../env';
import { fetchYahooMarketNews } from '../providers/yahoo';

export async function handleYahooMarketNews(
	env: Env,
	search: URLSearchParams
): Promise<Response> {
	const limit = Math.min(parseInt(search.get('limit') || '15') || 15, 20);
	const news = await fetchYahooMarketNews(limit);
	return Response.json(news, {
		headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' }
	});
}
