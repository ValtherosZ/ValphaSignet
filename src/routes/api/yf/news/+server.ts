import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	try {
		const { getNews } = await import('@/lib/api/yahoo-finance');
		const data = await getNews(symbol);
		return Response.json(data);
	} catch {
		return Response.json({ error: 'Failed to fetch Yahoo Finance news' }, { status: 502 });
	}
};
