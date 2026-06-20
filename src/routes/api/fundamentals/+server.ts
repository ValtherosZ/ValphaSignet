import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbols = url.searchParams.get('symbols')?.split(',').filter(Boolean) || [];
	const { getLatestFundamentals } = await import('@/lib/db/market-data');
	const map = await getLatestFundamentals(symbols);
	const result: Record<string, any> = {};
	map.forEach((v, k) => { result[k] = v; });
	return Response.json(result);
};
