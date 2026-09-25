import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { queryKeys } from '$lib/queries/keys';
import { runMutation } from './run-mutation';
import type { WatchlistRow } from '$lib/db/types';

// ---- Plain fetchers (no query client) --------------------------------------

const workerUrl = import.meta.env.VITE_WORKER_URL;

/** Bound every raw fetch — a stalled Worker/BFF socket previously left the
 *  watchlist query `isPending` with shimmering skeletons on EVERY page (the
 *  shell watchers subscribe to it). 10s matches the api-client SDK default. */
const WL_TIMEOUT_MS = 10_000;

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
		headers: { Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(WL_TIMEOUT_MS)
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
		signal: AbortSignal.timeout(WL_TIMEOUT_MS),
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
		headers: wlHeaders(token),
		signal: AbortSignal.timeout(WL_TIMEOUT_MS)
	});
	if (!res.ok) throw new Error('Failed to remove from watchlist');
}

export async function setWatchlistNote(token: string | null, symbol: string, notes: string): Promise<void> {
	const res = await fetch(wlUrl('/watchlist'), {
		method: 'PATCH',
		headers: wlHeaders(token),
		signal: AbortSignal.timeout(WL_TIMEOUT_MS),
		body: JSON.stringify({ symbol, notes })
	});
	if (!res.ok) throw new Error('Failed to update note');
}

export async function reorderWatchlistItems(token: string | null, symbols: string[]): Promise<void> {
	const res = await fetch(wlUrl('/watchlist'), {
		method: 'PATCH',
		headers: wlHeaders(token),
		signal: AbortSignal.timeout(WL_TIMEOUT_MS),
		body: JSON.stringify({ symbols })
	});
	if (!res.ok) throw new Error('Failed to reorder watchlist');
}

// ---- Hooks ------------------------------------------------------------------

/**
 * Auth-aware watchlist query. Keyed under `['auth', userId, 'watchlist']`.
 * `placeholderData` keeps the previous list visible while a refetch runs
 * (post-mutation invalidations) so rows don't flash.
 */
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
		placeholderData: (prev: WatchlistRow[] | undefined) => prev
	}));
}

/**
 * Mutation helpers with optimistic updates via the shared runMutation flow:
 * optimistic write → mutate → invalidate; errors roll back + toast
 * (limit rejections get the Upgrade action). Success toasts only for major
 * actions — note/reorder stay silent when they succeed.
 */
export function useWatchlistMutations() {
	const auth = useAuth();
	const key = () => ['auth', auth.userId, ...queryKeys.watchlist.all] as const;

	return {
		add(symbol: string, name?: string | null) {
			const sym = symbol.toUpperCase();
			return runMutation<WatchlistRow>(
				{
					queryKey: key(),
					optimistic: (rows: WatchlistRow[]) => [
						...rows,
						{
							id: `tmp-${sym}`,
							user_id: auth.userId ?? '',
							symbol: sym,
							name: name ?? null,
							notes: null,
							sort_order: rows.length,
							added_at: new Date().toISOString()
						} satisfies WatchlistRow
					],
					successToast: `${sym} added to your watchlist`,
					errorToast: `Couldn't add ${sym}`
				},
				async () => addWatchlistItem(await auth.getToken(), symbol, name)
			);
		},
		remove(symbol: string) {
			const sym = symbol.toUpperCase();
			return runMutation(
				{
					queryKey: key(),
					optimistic: (rows: WatchlistRow[]) => rows.filter((r) => r.symbol !== sym),
					successToast: `${sym} removed from watchlist`,
					errorToast: `Couldn't remove ${sym}`
				},
				async () => removeWatchlistItem(await auth.getToken(), symbol)
			);
		},
		setNote(symbol: string, notes: string) {
			const sym = symbol.toUpperCase();
			return runMutation(
				{
					queryKey: key(),
					optimistic: (rows: WatchlistRow[]) =>
						rows.map((r) => (r.symbol === sym ? { ...r, notes } : r)),
					errorToast: 'Failed to save note'
				},
				async () => setWatchlistNote(await auth.getToken(), symbol, notes)
			);
		},
		reorder(symbols: string[]) {
			return runMutation(
				{
					queryKey: key(),
					optimistic: (rows: WatchlistRow[]) => {
						const order = new Map(symbols.map((s, i) => [s.toUpperCase(), i]));
						return rows
							.map((r) => ({ ...r, sort_order: order.get(r.symbol) ?? r.sort_order }))
							.sort((a, b) => a.sort_order - b.sort_order);
					},
					errorToast: "Couldn't save the new order"
				},
				async () => reorderWatchlistItems(await auth.getToken(), symbols)
			);
		}
	};
}
