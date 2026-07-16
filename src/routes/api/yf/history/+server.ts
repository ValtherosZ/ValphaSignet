import type { RequestHandler } from '@sveltejs/kit';
import { getWorkerHistory } from '@/lib/server/worker';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const range = url.searchParams.get('range') || '1y';
	const interval = url.searchParams.get('interval') || '1d';
	try {
		const workerData = await getWorkerHistory(symbol, range, interval);
		if (workerData) return Response.json(workerData, { headers: CACHE_OK });
		return Response.json([], { headers: CACHE_ERR });
	} catch {
		return Response.json([], { headers: CACHE_ERR });
	}
};
