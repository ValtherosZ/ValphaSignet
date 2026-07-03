import type { RequestHandler } from '@sveltejs/kit';

// Fresh quote for the live price chart. Resolved server-side via Yahoo
// Finance chart API. We preserve the legacy client contract
// { symbol, price, change, changePercent } so existing consumers are unchanged.
// Edge-cached 15s + SWR: quotes are shared across users, so the CDN absorbs the
// fan-out and Yahoo only sees ~uniqueSymbols / 15s — failures stay no-store.
const EDGE_CACHE = 'public, s-maxage=15, stale-while-revalidate=60';
const NO_STORE = 'no-store';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = (url.searchParams.get('symbol') || 'AAPL').trim().toUpperCase();

	try {
		const { getQuoteFromChart } = await import('@/lib/api/yahoo-finance');
		const q = await getQuoteFromChart(symbol);
		if (!q || q.price <= 0) {
			return Response.json(
				{ symbol, price: null, change: null, changePercent: null },
				{ status: 502, headers: { 'Cache-Control': NO_STORE } }
			);
		}
		return Response.json(
			{
				symbol: q.symbol,
				price: q.price,
				change: q.change,
				changePercent: q.changePercent
			},
			{ headers: { 'Cache-Control': EDGE_CACHE } }
		);
	} catch {
		return Response.json(
			{ symbol, price: null, change: null, changePercent: null },
			{ status: 502, headers: { 'Cache-Control': NO_STORE } }
		);
	}
};
