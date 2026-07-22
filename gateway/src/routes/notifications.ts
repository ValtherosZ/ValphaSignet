/**
 * `GET /notifications?unread=true&limit=20` — user notifications read via the
 * Worker (no Vercel cold start). Auth: Clerk JWT → `sub` (userId). Mirrors the
 * BFF `/api/notifications` GET (`getUnreadNotifications`/`getAllNotifications`)
 * column-for-column so the client consumes it unchanged.
 */
import type { Env } from '../env';
import { getNotifications } from '../lib/supabase-rest';

export async function handleNotifications(env: Env, userId: string, url: URL): Promise<Response> {
	const unreadOnly = url.searchParams.get('unread') === 'true';
	const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '20', 10) || 20, 1), 50);
	const data = await getNotifications(env, userId, unreadOnly, limit);
	return Response.json(data);
}
