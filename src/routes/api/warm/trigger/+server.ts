import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';
import { warmQuotes } from '@/lib/server/warm';

export const POST: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) {
		return Response.json({ error: 'unauthorized' }, { status: 401 });
	}

	const result = await warmQuotes();
	return Response.json(result, { status: result.ok ? 200 : 500 });
};
