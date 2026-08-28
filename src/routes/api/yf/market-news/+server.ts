import type { RequestHandler } from '@sveltejs/kit';
import { getWorkerYahooMarketNews } from '@/lib/server/worker';
import { getMarketNews } from '@/lib/api/yahoo-finance';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

/**
 * General market news from Yahoo's search endpoint — real article thumbnails,
 * unlike Finnhub's Reuters feed (source-logo-only images). Blended into the
 * market feed by `loadMarketNews`; safe to fail (client treats [] as "no
 * Yahoo items" and serves Finnhub alone).
 *
 * Worker path first (Cloudflare egress reaches Yahoo reliably); direct
 * fetch as fallback. Both failures log `[yf-market-news]` for diagnosis.
 */
export const GET: RequestHandler = async ({ url }) => {
	const limit = Math.min(parseInt(url.searchParams.get('limit') || '15') || 15, 20);

	const fromWorker = await getWorkerYahooMarketNews(limit);
	if (fromWorker && fromWorker.length > 0) {
		return Response.json(fromWorker, { headers: CACHE_OK });
	}

	try {
		const data = await getMarketNews(limit);
		if (data.length === 0 && !fromWorker) {
			console.error('[yf-market-news] worker unreachable and direct Yahoo fetch returned 0 items');
		}
		return Response.json(data, { headers: data.length > 0 ? CACHE_OK : CACHE_ERR });
	} catch (e) {
		console.error('[yf-market-news] direct fetch error:', e instanceof Error ? e.message : e);
		return Response.json([], { headers: CACHE_ERR });
	}
};
