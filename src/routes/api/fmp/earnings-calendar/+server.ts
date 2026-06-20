import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const from = url.searchParams.get('from') || new Date().toISOString().split('T')[0];
	const to = url.searchParams.get('to') || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
	try {
		const { getEarningsCalendar } = await import('@/lib/api/fmp');
		const data = await getEarningsCalendar(from, to);
		return Response.json(data);
	} catch {
		return Response.json([]);
	}
};
