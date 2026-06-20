import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	try {
		const { getInsiderTrading } = await import('@/lib/api/fmp');
		const data = await getInsiderTrading(symbol);
		return Response.json(data);
	} catch {
		return Response.json([]);
	}
};
