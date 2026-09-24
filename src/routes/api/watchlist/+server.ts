import type { RequestHandler } from '@sveltejs/kit';
import {
	parseWatchlistAdd,
	parseWatchlistNote,
	parseWatchlistReorder
} from '$shared/watchlist';
import { tierLimits, limitReachedMessage } from '$shared/tiers';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const { getWatchlist } = await import('@/lib/db/watchlist');
	const rows = await getWatchlist(userId);
	return Response.json(rows);
};

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const body = parseWatchlistAdd(await event.request.json().catch(() => null));
	if (!body) return Response.json({ error: 'Invalid symbol' }, { status: 400 });

	// Tier-aware watchlist limit — matrix + message come from the shared
	// module (same source the gateway reads).
	const { getWatchlist } = await import('@/lib/db/watchlist');
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const status = await getSubscriptionStatus(userId);
	const wlLimit = tierLimits(status).watchlist;
	if (wlLimit !== null) {
		const existing = await getWatchlist(userId);
		if (existing.length >= wlLimit) {
			return Response.json({ error: limitReachedMessage('watchlist', wlLimit) }, { status: 403 });
		}
	}

	const { addToWatchlist } = await import('@/lib/db/watchlist');
	const row = await addToWatchlist(body, userId);
	return Response.json(row);
};

export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const symbol = event.url.searchParams.get('symbol');
	if (!symbol) return Response.json({ error: 'symbol required' }, { status: 400 });
	const { removeFromWatchlist } = await import('@/lib/db/watchlist');
	await removeFromWatchlist(symbol, userId);
	return Response.json({ ok: true });
};

export const PATCH: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const raw = await event.request.json().catch(() => null);

	// Reorder: { symbols: [...] }
	if (raw && Array.isArray((raw as { symbols?: unknown }).symbols)) {
		const symbols = parseWatchlistReorder(raw);
		if (!symbols) return Response.json({ error: 'Invalid symbols' }, { status: 400 });
		const { reorderWatchlist } = await import('@/lib/db/watchlist');
		await reorderWatchlist(symbols, userId);
		return Response.json({ ok: true });
	}

	// Note update: { symbol, notes }
	const note = parseWatchlistNote(raw);
	if (!note) return Response.json({ error: 'Invalid note payload' }, { status: 400 });
	const { updateWatchlistNote } = await import('@/lib/db/watchlist');
	await updateWatchlistNote(note.symbol, note.notes, userId);
	return Response.json({ ok: true });
};
