import type { RequestHandler } from '@sveltejs/kit';
import { getWorkerFilings, workerConfigured } from '$lib/server/worker';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const form = url.searchParams.get('form') || undefined;
	const limit = parseInt(url.searchParams.get('limit') || '10');

	// 1. Worker gateway (API_CACHE 1h + per-isolate CIK map) — avoids the
	//    ~6MB SEC company_tickers.json download on every cold start.
	if (workerConfigured()) {
		const workerData = await getWorkerFilings(symbol, form, limit);
		if (workerData) {
			return Response.json(workerData);
		}
		// Worker unreachable → fall through to direct SEC
	}

	// 2. Direct SEC EDGAR fallback (previous behavior).
	try {
		const { getFilings } = await import('@/lib/api/sec-edgar');
		const data = await getFilings(symbol, form, limit);
		return Response.json(data);
	} catch {
		return Response.json([]);
	}
};
