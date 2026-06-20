import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') || 'AAPL';
	try {
		const { getCompanyProfile } = await import('@/lib/api/fmp');
		const data = await getCompanyProfile(symbol);
		return Response.json(data);
	} catch {
		return Response.json(null);
	}
};
