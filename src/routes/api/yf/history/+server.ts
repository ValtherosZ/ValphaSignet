import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const range = url.searchParams.get('range') || '1y';
	const interval = url.searchParams.get('interval') || '1d';
	try {
		const { getHistory } = await import('@/lib/api/yahoo-finance');
		const data = await getHistory(symbol, range, interval);
		return Response.json(data);
	} catch {
		return Response.json(null);
	}
};
