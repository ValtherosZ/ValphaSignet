import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async () => {
	const { getEconomicDashboard } = await import('@/lib/api/fred');
	const data = await getEconomicDashboard();
	return Response.json(data);
};
