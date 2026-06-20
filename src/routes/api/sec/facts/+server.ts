import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	const structured = url.searchParams.get('structured') === 'true';
	try {
		const sec = await import('@/lib/api/sec-edgar');
		const data = structured ? await sec.getCompanyFactsStructured(symbol) : await sec.getCompanyFacts(symbol);
		return Response.json(data);
	} catch {
		return Response.json(structured ? { symbol, facts: [] } : {});
	}
};
