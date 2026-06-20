import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	try {
		const { getRecommendations } = await import('@/lib/api/yahoo-finance');
		const data = await getRecommendations(symbol);
		return Response.json(data);
	} catch {
		return Response.json(null);
	}
};
