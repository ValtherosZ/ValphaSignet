import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	try {
		const { getEarnings } = await import('@/lib/api/yahoo-finance');
		const data = await getEarnings(symbol);
		return Response.json(data);
	} catch {
		return Response.json(null);
	}
};
