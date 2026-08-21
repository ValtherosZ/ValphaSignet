/**
 * Watchlist payload validation shared by the BFF (`/api/watchlist`) and the
 * gateway (`/watchlist`) — the bounds were previously duplicated as zod
 * schemas on one side and manual checks on the other.
 *
 * Runtime-agnostic (no zod): plain parsers returning `null` on invalid input
 * so both surfaces answer a clean 400 instead of the BFF's old behavior of
 * zod `.parse` throwing into a 500.
 */

export const WATCHLIST_SYMBOL_MAX = 20;
export const WATCHLIST_NAME_MAX = 200;
export const WATCHLIST_NOTES_MAX = 2000;

export interface WatchlistAddInput {
	symbol: string;
	name: string | null;
}

/** `{ symbol, name? }` — trims the symbol, caps the display name. */
export function parseWatchlistAdd(body: unknown): WatchlistAddInput | null {
	if (typeof body !== 'object' || body === null) return null;
	const b = body as { symbol?: unknown; name?: unknown };
	if (typeof b.symbol !== 'string') return null;
	const symbol = b.symbol.trim();
	if (!symbol || symbol.length > WATCHLIST_SYMBOL_MAX) return null;
	let name: string | null = null;
	if (typeof b.name === 'string') name = b.name.slice(0, WATCHLIST_NAME_MAX);
	return { symbol, name };
}

export interface WatchlistNoteInput {
	symbol: string;
	notes: string;
}

/** `{ symbol, notes }` — notes required, capped. */
export function parseWatchlistNote(body: unknown): WatchlistNoteInput | null {
	if (typeof body !== 'object' || body === null) return null;
	const b = body as { symbol?: unknown; notes?: unknown };
	if (typeof b.symbol !== 'string' || typeof b.notes !== 'string') return null;
	const symbol = b.symbol.trim();
	if (!symbol || symbol.length > WATCHLIST_SYMBOL_MAX) return null;
	if (b.notes.length > WATCHLIST_NOTES_MAX) return null;
	return { symbol, notes: b.notes };
}

/** `{ symbols: [...] }` reorder payload — non-empty, each a valid symbol. */
export function parseWatchlistReorder(body: unknown): string[] | null {
	if (typeof body !== 'object' || body === null) return null;
	const symbols = (body as { symbols?: unknown }).symbols;
	if (!Array.isArray(symbols) || symbols.length === 0) return null;
	const out: string[] = [];
	for (const s of symbols) {
		if (typeof s !== 'string') return null;
		const t = s.trim();
		if (!t || t.length > WATCHLIST_SYMBOL_MAX) return null;
		out.push(t);
	}
	return out;
}
