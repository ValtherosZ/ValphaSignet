import type { RequestHandler } from '@sveltejs/kit';
import { getWorkerHistory, type WorkerHistoryCandle } from '@/lib/server/worker';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

/** Drop rows that would poison a d3 scale (non-finite/non-positive close or
 *  unparseable date). A single bad row makes layerchart's scaleUtc() emit
 *  NaN/Infinity and blank the entire chart, so guard before returning. */
function isValidCandle(c: WorkerHistoryCandle): boolean {
	if (!Number.isFinite(c.close) || c.close <= 0) return false;
	return Number.isFinite(new Date(c.date).getTime());
}

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const range = url.searchParams.get('range') || '1y';
	const interval = url.searchParams.get('interval') || '1d';
	try {
		const workerData = await getWorkerHistory(symbol, range, interval);
		if (workerData) return Response.json(workerData.filter(isValidCandle), { headers: CACHE_OK });
		return Response.json([], { headers: CACHE_ERR });
	} catch {
		return Response.json([], { headers: CACHE_ERR });
	}
};
