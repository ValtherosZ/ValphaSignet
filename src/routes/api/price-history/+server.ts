import type { RequestHandler } from '@sveltejs/kit';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' };

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol');
	const hours = parseInt(url.searchParams.get('hours') || '24') || 24;
	const multi = url.searchParams.get('symbols')?.split(',').filter(Boolean) || [];

	if (multi.length > 0) {
		const { getMultiSparklines } = await import('@/lib/db/market-data');
		const map = await getMultiSparklines(multi, hours);
		const result: Record<string, any[]> = {};
		map.forEach((v, k) => { result[k] = v; });
		return Response.json(result, { headers: CACHE_OK });
	}

	if (!symbol) return Response.json({ error: 'symbol or symbols required' }, { status: 400 });
	const { getSparkline } = await import('@/lib/db/market-data');
	const data = await getSparkline(symbol, hours);
	return Response.json(data, { headers: CACHE_OK });
};
