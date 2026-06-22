import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const range = url.searchParams.get('range') || '1y';
	const interval = url.searchParams.get('interval') || '1d';
	try {
		// Try the Rust engine first (Finnhub-backed, cached)
		const { getEngineCandles } = await import('@/lib/server/engine');
		const engineData = await getEngineCandles(symbol, range, interval);
		if (engineData && engineData.length > 0) {
			return Response.json(engineData);
		}

		// Fall back to Yahoo Finance
		const { getHistory } = await import('@/lib/api/yahoo-finance');
		const data = await getHistory(symbol, range, interval);
		return Response.json(data);
	} catch {
		return Response.json(null);
	}
};
