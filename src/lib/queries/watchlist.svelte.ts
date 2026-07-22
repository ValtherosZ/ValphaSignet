import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import type { WatchlistRow } from '$lib/db/types';

// ---- Plain fetchers (no query client) --------------------------------------

export async function fetchWatchlist(token: string): Promise<WatchlistRow[]> {
	const workerUrl = import.meta.env.VITE_WORKER_URL;
	if (!workerUrl) throw new Error('VITE_WORKER_URL not configured');
	const res = await fetch(`${workerUrl}/watchlist`, {
		headers: { Authorization: `Bearer ${token}` }
	});
	if (!res.ok) throw new Error('Failed to load watchlist');
	return res.json();
}

export async function addWatchlistItem(symbol: string, name?: string | null): Promise<WatchlistRow> {
	const res = await fetch('/api/watchlist', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ symbol, name: name ?? null }),
	});
	if (!res.ok) throw new Error('Failed to add to watchlist');
	return res.json();
}

export async function removeWatchlistItem(symbol: string): Promise<void> {
	const res = await fetch(`/api/watchlist?symbol=${encodeURIComponent(symbol)}`, { method: 'DELETE' });
	if (!res.ok) throw new Error('Failed to remove from watchlist');
}

export async function setWatchlistNote(symbol: string, notes: string): Promise<void> {
	const res = await fetch('/api/watchlist', {
		method: 'PATCH',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ symbol, notes }),
	});
	if (!res.ok) throw new Error('Failed to update note');
}

export async function reorderWatchlistItems(symbols: string[]): Promise<void> {
	const res = await fetch('/api/watchlist', {
		method: 'PATCH',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ symbols }),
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
			return run(() => addWatchlistItem(symbol, name), (rows) => [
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
			return run(() => removeWatchlistItem(symbol), (rows) => rows.filter((r) => r.symbol !== sym));
		},
		setNote(symbol: string, notes: string) {
			const sym = symbol.toUpperCase();
			return run(() => setWatchlistNote(symbol, notes), (rows) =>
				rows.map((r) => (r.symbol === sym ? { ...r, notes } : r))
			);
		},
		reorder(symbols: string[]) {
			return run(() => reorderWatchlistItems(symbols), (rows) => {
				const order = new Map(symbols.map((s, i) => [s.toUpperCase(), i]));
				return rows
					.map((r) => ({ ...r, sort_order: order.get(r.symbol) ?? r.sort_order }))
					.sort((a, b) => a.sort_order - b.sort_order);
			});
		},
	};
}
