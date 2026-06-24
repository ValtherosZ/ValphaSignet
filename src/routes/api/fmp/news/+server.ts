import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || undefined;
	try {
		const { getFMPNews } = await import('@/lib/api/fmp');
		const data = await getFMPNews(symbol);
		return Response.json(data);
	} catch {
		return Response.json({ error: 'Failed to fetch FMP news' }, { status: 502 });
	}
};
