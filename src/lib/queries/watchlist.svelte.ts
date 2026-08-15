import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import type { WatchlistRow } from '$lib/db/types';

// ---- Plain fetchers (no query client) --------------------------------------

const workerUrl = import.meta.env.VITE_WORKER_URL;

function wlUrl(path: string): string {
	return workerUrl ? `${workerUrl.replace(/\/+$/, '')}${path}` : path;
}

function wlHeaders(token: string | null): Record<string, string> {
	return workerUrl && token
		? { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }
		: { 'content-type': 'application/json' };
}

export async function fetchWatchlist(token: string): Promise<WatchlistRow[]> {
	if (!workerUrl) throw new Error('VITE_WORKER_URL not configured');
	const res = await fetch(wlUrl('/watchlist'), {
		headers: { Authorization: `Bearer ${token}` }
	});
	if (!res.ok) throw new Error('Failed to load watchlist');
	return res.json();
}

export async function addWatchlistItem(
	token: string | null,
	symbol: string,
	name?: string | null
): Promise<WatchlistRow> {
	const res = await fetch(wlUrl('/watchlist'), {
		method: 'POST',
		headers: wlHeaders(token),
		body: JSON.stringify({ symbol, name: name ?? null })
	});
	if (!res.ok) {
		const j = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(j.error || 'Failed to add to watchlist');
	}
	return res.json();
}

export async function removeWatchlistItem(token: string | null, symbol: string): Promise<void> {
	const res = await fetch(wlUrl(`/watchlist?symbol=${encodeURIComponent(symbol)}`), {
		method: 'DELETE',
		headers: wlHeaders(token)
	});
	if (!res.ok) throw new Error('Failed to remove from watchlist');
}

export async function setWatchlistNote(token: string | null, symbol: string, notes: string): Promise<void> {
	const res = await fetch(wlUrl('/watchlist'), {
		method: 'PATCH',
		headers: wlHeaders(token),
		body: JSON.stringify({ symbol, notes })
	});
	if (!res.ok) throw new Error('Failed to update note');
}

export async function reorderWatchlistItems(token: string | null, symbols: string[]): Promise<void> {
	const res = await fetch(wlUrl('/watchlist'), {
		method: 'PATCH',
		headers: wlHeaders(token),
		body: JSON.stringify({ symbols })
	});
	if (!res.ok) throw new Error('Failed to reorder watchlist');
}

// ---- Hooks ------------------------------------------------------------------

/** Auth-aware watchlist query. Keyed under `['auth', userId, 'watchlist']`. */
export function useWatchlist() {
	const auth = useAuth();
	return createAuthQuery<WatchlistRow[]>(() => ({
		queryKey: queryKeys.watchlist.all,
		queryFn: async () => {
			const token = await auth.getToken();
			if (!token) throw new Error('Not authenticated');
			return fetchWatchlist(token);
		},
		staleTime: 60_000,
		retry: 1,
	}));
}

/**
 * Mutation helpers with optimistic updates. Each applies an optimistic
 * `setQueryData` against the auth-prefixed watchlist key, then refetches.
 */
export function useWatchlistMutations() {
	const auth = useAuth();
	const qc = useQueryClient();
	const key = () => ['auth', auth.userId, ...queryKeys.watchlist.all] as const;

	async function run(fn: () => Promise<unknown>, optimistic: (rows: WatchlistRow[]) => WatchlistRow[]) {
		const prev = qc.getQueryData<WatchlistRow[]>(key());
		if (prev) qc.setQueryData(key(), optimistic(prev));
		try {
			await fn();
		} catch (e) {
			qc.invalidateQueries({ queryKey: key() });
			throw e;
		} finally {
			qc.invalidateQueries({ queryKey: key() });
		}
	}

	return {
		add(symbol: string, name?: string | null) {
			const sym = symbol.toUpperCase();
			return run(async () => addWatchlistItem(await auth.getToken(), symbol, name), (rows) => [
				...rows,
				{
					id: `tmp-${sym}`,
					user_id: auth.userId ?? '',
					symbol: sym,
					name: name ?? null,
					notes: null,
					sort_order: rows.length,
					added_at: new Date().toISOString(),
				} satisfies WatchlistRow,
			]);
		},
		remove(symbol: string) {
			const sym = symbol.toUpperCase();
			return run(async () => removeWatchlistItem(await auth.getToken(), symbol), (rows) => rows.filter((r) => r.symbol !== sym));
		},
		setNote(symbol: string, notes: string) {
			const sym = symbol.toUpperCase();
			return run(async () => setWatchlistNote(await auth.getToken(), symbol, notes), (rows) =>
				rows.map((r) => (r.symbol === sym ? { ...r, notes } : r))
			);
		},
		reorder(symbols: string[]) {
			return run(async () => reorderWatchlistItems(await auth.getToken(), symbols), (rows) => {
				const order = new Map(symbols.map((s, i) => [s.toUpperCase(), i]));
				return rows
					.map((r) => ({ ...r, sort_order: order.get(r.symbol) ?? r.sort_order }))
					.sort((a, b) => a.sort_order - b.sort_order);
			});
		},
	};
}
