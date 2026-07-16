import type { RequestHandler } from '@sveltejs/kit';
import { getWorkerSymbolNews } from '@/lib/server/worker';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	try {
		const workerData = await getWorkerSymbolNews(symbol);
		if (workerData && workerData.length > 0) {
			return Response.json(workerData, { headers: CACHE_OK });
		}
		const { getNews } = await import('@/lib/api/yahoo-finance');
		const data = await getNews(symbol);
		return Response.json(data, { headers: CACHE_OK });
	} catch {
		return Response.json({ error: 'Failed to fetch news' }, { status: 502, headers: CACHE_ERR });
	}
};
