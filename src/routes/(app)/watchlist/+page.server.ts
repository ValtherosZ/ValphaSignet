import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { queryKeys } from '$lib/queries/keys';
import { workerUrl, workerConfigured } from '$lib/server/worker';
import { issueAppToken } from '$lib/server/app-token';

/** Cap SSR prefetch so a slow Worker never blocks first byte. 5000ms covers
 *  Worker cold-path latency; the client query refetches if this still aborts. */
const TIMEOUT = 5000;

/** Gateway quote wire shape (snake_case), one entry of fresh/stale. */
interface WireQuote {
	symbol: string;
	price: number;
	change: number;
	change_percent: number;
	high: number;
	low: number;
	open: number;
	previous_close: number;
}

/**
 * SSR-prefetch the watchlist so /watchlist renders with data on first paint
 * instead of firing `useWatchlist` post-hydration. The data lives on the Worker
 * (browser→Worker-direct on the live path to avoid Vercel cold starts), so the
 * prefetch mints a 15-min app token (signed with INTERNAL_API_SECRET + the
 * Clerk userId) the Worker accepts as `{ kind: 'clerk', sub: userId }`. The key
 * mirrors `useWatchlist` exactly: `['auth', userId, 'watchlist']`.
 *
 * ALSO SSR-embeds last-known quotes so rows render with prices on FIRST paint
 * (mirrors the dashboard's /api/assets pattern). The quotes key must match
 * `useQuotes` EXACTLY — the unprefixed FIXED key `['quotes', 'batch']` (no
 * ['auth', userId] prefix; see keys.ts) — which the client's shared union
 * query reads on this page, so hydration hits the cache instead of refetching.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const queryClient = makeQueryClient();
	const userId = locals.auth?.()?.userId;
	if (userId && workerConfigured()) {
		const token = await issueAppToken(userId).catch(() => null);
		if (token) {
			// 1) Watchlist rows (best-effort — client retries post-hydration).
			let rows: { symbol: string }[] = [];
			try {
				await queryClient.prefetchQuery({
					queryKey: ['auth', userId, ...queryKeys.watchlist.all],
					queryFn: async () => {
						const res = await fetch(`${workerUrl()}/watchlist`, {
							headers: { Authorization: `Bearer ${token}` },
							signal: AbortSignal.timeout(TIMEOUT)
						});
						if (!res.ok) throw new Error(`watchlist ${res.status}`);
						return res.json();
					},
					staleTime: 60_000
				});
				rows =
					(queryClient.getQueryData(['auth', userId, ...queryKeys.watchlist.all]) as
						| { symbol: string }[]
						| undefined) ?? [];
			} catch {
				// server fetch failed or timed out — the client query retries
			}

			// 2) Embedded quotes (best-effort — the client poll fills in).
			// Key must mirror `useQuotes` EXACTLY — it uses the RAW createQuery
			// (no ['auth', userId] prefix; the union-getter design shares the
			// unprefixed FIXED key across pages): ['quotes', 'batch']. The
			// prefetched symbols seed that shared cache entry; the client
			// union-catch-up effect expands it to the full set once.
			const quoteSymbols = [...new Set(rows.map((r) => r.symbol.toUpperCase()))].sort();
			if (quoteSymbols.length > 0) {
				try {
					await queryClient.prefetchQuery({
						queryKey: queryKeys.quotes.batch(),
						queryFn: async () => {
							const res = await fetch(
								`${workerUrl()}/quotes/batch?symbols=${encodeURIComponent(quoteSymbols.join(','))}`,
								{
									headers: { Authorization: `Bearer ${token}` },
									signal: AbortSignal.timeout(TIMEOUT)
								}
							);
							// THROW on failure (never return {}): this prefetch writes
						// under the shared FIXED key ['quotes','batch'] — a cached
						// empty object would pose as success for the 30s staleTime
						// and blank every page that reads the union (dashboard
						// included) until the next poll. prefetchQuery swallows
						// the error; the client poll fills in.
						if (!res.ok) throw new Error(`quotes-batch ${res.status}`);
							const batch = (await res.json()) as { fresh?: WireQuote[]; stale?: WireQuote[] };
							// camelCase map, fresh wins over stale (same merge
							// semantics as engineBatchToQuotes).
							const out: Record<string, unknown> = {};
							for (const q of batch.stale ?? []) {
								out[q.symbol] = {
									symbol: q.symbol,
									price: q.price,
									change: q.change,
									changePercent: q.change_percent,
									high: q.high,
									low: q.low,
									open: q.open,
									previousClose: q.previous_close,
									_stale: true
								};
							}
							for (const q of batch.fresh ?? []) {
								out[q.symbol] = {
									symbol: q.symbol,
									price: q.price,
									change: q.change,
									changePercent: q.change_percent,
									high: q.high,
									low: q.low,
									open: q.open,
									previousClose: q.previous_close
								};
							}
							return out;
						},
						staleTime: 30_000
					});
				} catch {
					// best-effort — the client poll fills in
				}
			}
		}
	}
	return { queryClientState: dehydrate(queryClient) };
};
