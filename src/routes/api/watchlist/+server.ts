import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

const addSchema = z.object({
	symbol: z.string().min(1).max(20),
	name: z.string().max(200).nullable().optional(),
});

const noteSchema = z.object({
	symbol: z.string().min(1).max(20),
	notes: z.string().max(2000),
});

const reorderSchema = z.object({
	symbols: z.array(z.string().min(1).max(20)),
});

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const { getWatchlist } = await import('@/lib/db/watchlist');
	const rows = await getWatchlist(userId);
	return Response.json(rows);
};

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const body = addSchema.parse(await event.request.json());
	const { addToWatchlist } = await import('@/lib/db/watchlist');
	const row = await addToWatchlist(body, userId);
	return Response.json(row);
};

export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const symbol = event.url.searchParams.get('symbol');
	if (!symbol) return Response.json({ error: 'symbol required' }, { status: 400 });
	const { removeFromWatchlist } = await import('@/lib/db/watchlist');
	await removeFromWatchlist(symbol, userId);
	return Response.json({ ok: true });
};

export const PATCH: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const body = await event.request.json();

	// Reorder: { symbols: [...] }
	if (Array.isArray(body?.symbols)) {
		const { symbols } = reorderSchema.parse(body);
		const { reorderWatchlist } = await import('@/lib/db/watchlist');
		await reorderWatchlist(symbols, userId);
		return Response.json({ ok: true });
	}

	// Note update: { symbol, notes }
	const { symbol, notes } = noteSchema.parse(body);
	const { updateWatchlistNote } = await import('@/lib/db/watchlist');
	await updateWatchlistNote(symbol, notes, userId);
	return Response.json({ ok: true });
};
