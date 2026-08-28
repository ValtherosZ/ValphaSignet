import type { RequestHandler } from '@sveltejs/kit';
import { getMarketNews } from '@/lib/api/yahoo-finance';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

/**
 * General market news from Yahoo's search endpoint — real article thumbnails,
 * unlike Finnhub's Reuters feed (source-logo-only images). Blended into the
 * market feed by `loadMarketNews`; safe to fail (client treats [] as "no
 * Yahoo items" and serves Finnhub alone).
 */
export const GET: RequestHandler = async ({ url }) => {
	const limit = Math.min(parseInt(url.searchParams.get('limit') || '15') || 15, 20);
	try {
		const data = await getMarketNews(limit);
		return Response.json(data, { headers: CACHE_OK });
	} catch {
		return Response.json([], { headers: CACHE_ERR });
	}
};
