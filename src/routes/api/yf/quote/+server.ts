import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbols = (url.searchParams.get('symbols') || 'AAPL').split(',').filter(Boolean);
	try {
		const { getQuoteFromChart } = await import('@/lib/api/yahoo-finance');
		const results = await Promise.allSettled(symbols.map((s) => getQuoteFromChart(s)));
		const data = results
			.map((r, i) => (r.status === 'fulfilled' && r.value ? { ...r.value, symbol: symbols[i] } : null))
			.filter(Boolean);
		return Response.json(data);
	} catch {
		return Response.json({});
	}
};
