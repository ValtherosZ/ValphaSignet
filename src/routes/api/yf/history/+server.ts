import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const range = url.searchParams.get('range') || '1y';
	const interval = url.searchParams.get('interval') || '1d';
	try {
		// Yahoo is the sole OHLCV source for charts now (the Rust engine's
		// Finnhub candle path was removed with the Lambda). Finnhub free-tier
		// candle access is restricted, so Yahoo is both simpler and more reliable.
		const { getHistory } = await import('@/lib/api/yahoo-finance');
		const data = await getHistory(symbol, range, interval);
		return Response.json(data);
	} catch {
		return Response.json(null);
	}
};
