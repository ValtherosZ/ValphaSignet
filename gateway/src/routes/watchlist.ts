/**
 * `GET /watchlist` — user watchlist read via the Worker (no Vercel cold start).
 * Auth: Clerk JWT → `sub` (userId). Mirrors the BFF `/api/watchlist` GET
 * (`getWatchlist`) column-for-column. Writes (add/remove/reorder) stay on the
 * Vercel BFF; this route is read-only.
 */
import type { Env } from '../env';
import { getWatchlist } from '../lib/supabase-rest';

export async function handleWatchlist(env: Env, userId: string): Promise<Response> {
	const data = await getWatchlist(env, userId);
	return Response.json(data);
}
