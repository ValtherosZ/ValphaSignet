/**
 * Watchlist read + writes via the Worker (no Vercel cold start).
 * Auth: Clerk JWT → `sub` (userId). Mirrors the BFF `/api/watchlist` routes
 * (`src/routes/api/watchlist/+server.ts` + `src/lib/db/watchlist.ts`)
 * column-for-column, including tier limits and validation bounds.
 */
import type { Env } from '../env';
import {
	getWatchlist,
	countWatchlist,
	insertWatchlistItem,
	deleteWatchlistItem,
	updateWatchlistNote,
	reorderWatchlist,
	getUserSubscriptionStatus
} from '../lib/supabase-rest';
import { tierLimits } from '../lib/tiers';

export async function handleWatchlist(env: Env, userId: string): Promise<Response> {
	const data = await getWatchlist(env, userId);
	return Response.json(data);
}

/**
 * `POST /watchlist` — add an item (appended to the bottom). Tier-gated:
 * free=3, premium=10, investor=unlimited — 403 with the same message the
 * BFF returns (client limit-utils matches on "Upgrade").
 */
export async function handleWatchlistAdd(env: Env, userId: string, req: Request): Promise<Response> {
	const body = (await req.json().catch(() => null)) as { symbol?: unknown; name?: unknown } | null;
	const symbol = typeof body?.symbol === 'string' ? body.symbol.trim() : '';
	const name = typeof body?.name === 'string' ? body.name.slice(0, 200) : null;
	if (!symbol || symbol.length > 20) {
		return Response.json({ error: 'Invalid symbol' }, { status: 400 });
	}

	const status = await getUserSubscriptionStatus(env, userId).catch(() => 'free');
	const limit = tierLimits(status).watchlist;
	if (limit !== null) {
		const count = await countWatchlist(env, userId).catch(() => 0);
		if (count >= limit) {
			return Response.json(
				{ error: `Your plan allows up to ${limit} watchlist items. Upgrade for more.` },
				{ status: 403 }
			);
		}
	}

	const row = await insertWatchlistItem(env, userId, { symbol: symbol.toUpperCase(), name });
	if (!row) return Response.json({ error: 'Failed to add to watchlist' }, { status: 500 });
	return Response.json(row);
}

/** `DELETE /watchlist?symbol=X` — remove an item. */
export async function handleWatchlistRemove(env: Env, userId: string, url: URL): Promise<Response> {
	const symbol = url.searchParams.get('symbol')?.trim();
	if (!symbol) return Response.json({ error: 'symbol required' }, { status: 400 });
	await deleteWatchlistItem(env, userId, symbol.toUpperCase());
	return Response.json({ ok: true });
}

/**
 * `PATCH /watchlist` — two modes, mirroring the BFF:
 *   { symbols: [...] } → rewrite sort_order (manual reorder)
 *   { symbol, notes }  → update one item's note
 */
export async function handleWatchlistPatch(env: Env, userId: string, req: Request): Promise<Response> {
	const body = (await req.json().catch(() => null)) as
		| { symbols?: unknown }
		| { symbol?: unknown; notes?: unknown }
		| null;

	if (body && Array.isArray((body as { symbols?: unknown }).symbols)) {
		const symbols = (body as { symbols: unknown[] }).symbols;
		if (symbols.length === 0 || symbols.some((s) => typeof s !== 'string' || !s || s.length > 20)) {
			return Response.json({ error: 'Invalid symbols' }, { status: 400 });
		}
		await reorderWatchlist(
			env,
			userId,
			symbols.map((s) => (s as string).toUpperCase())
		);
		return Response.json({ ok: true });
	}

	const symbol = typeof (body as { symbol?: unknown })?.symbol === 'string' ? (body as { symbol: string }).symbol.trim() : '';
	const notes = typeof (body as { notes?: unknown })?.notes === 'string' ? (body as { notes: string }).notes : null;
	if (!symbol || symbol.length > 20 || notes === null || notes.length > 2000) {
		return Response.json({ error: 'Invalid note payload' }, { status: 400 });
	}
	await updateWatchlistNote(env, userId, symbol.toUpperCase(), notes);
	return Response.json({ ok: true });
}
