import type { RequestHandler } from '@sveltejs/kit';
import { warmMarketNews } from '@/lib/server/warm-news';
import { env } from '$env/dynamic/private';

const CRON_SECRET = env.CRON_SECRET || '';

function unauthorized() {
	return Response.json({ error: 'unauthorized' }, { status: 401 });
}

export const GET: RequestHandler = async ({ request }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const result = await warmMarketNews(30);
	return Response.json(result, { status: result.ok ? 200 : 500 });
};
