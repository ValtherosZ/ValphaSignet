import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const form = url.searchParams.get('form') || undefined;
	const limit = parseInt(url.searchParams.get('limit') || '10');
	try {
		const { getFilings } = await import('@/lib/api/sec-edgar');
		const data = await getFilings(symbol, form, limit);
		return Response.json(data);
	} catch {
		return Response.json({ error: 'Failed to fetch SEC filings' }, { status: 502 });
	}
};
