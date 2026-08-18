import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { queryKeys } from '$lib/queries/keys';
import type { BalanceEntry, ClosedTrade } from '$lib/db/types';

/**
 * Minimal trade shape — `closed_at`/`pnl`/`symbol` are always present
 * (buildEquitySeries + analytics metrics); the table columns are optional so
 * stale cached 3-column responses can't crash /analytics mid-rollout.
 */
export type EquityTrade = Pick<ClosedTrade, 'closed_at' | 'pnl' | 'symbol'> &
	Partial<Pick<ClosedTrade, 'entry_price' | 'exit_price' | 'quantity' | 'pnl_percent'>>;
/** Minimal entry shape — only what buildEquitySeries reads (deposit/withdrawal). */
export type EquityEntry = Pick<BalanceEntry, 'date' | 'type' | 'amount'>;

export interface EquityCurve {
	trades: EquityTrade[];
	entries: EquityEntry[];
}

/**
 * Worker-first (always-warm edge read); falls back to the BFF route when
 * the gateway isn't configured or errors. Big-payload tolerant: the Worker
 * gzips at the edge and has no serverless response-size ceiling.
 */
async function loadEquityCurve(token: string | null): Promise<EquityCurve> {
	const workerUrl = import.meta.env.VITE_WORKER_URL;
	if (workerUrl && token) {
		try {
			const res = await fetch(`${workerUrl.replace(/\/+$/, '')}/equity`, {
				headers: { Authorization: `Bearer ${token}` },
				signal: AbortSignal.timeout(15_000)
			});
			if (res.ok) return (await res.json()) as EquityCurve;
		} catch {
			/* fall through to BFF */
		}
	}
	const res = await fetch('/api/equity');
	if (!res.ok) throw new Error('Failed to load equity curve');
	return (await res.json()) as EquityCurve;
}

/**
 * Auth-aware equity-curve query. Fetches ALL closed trades + balance entries
 * (cap 10k) with minimal columns — complete history at a payload comparable
 * to the old capped fetch. Historical data rarely changes, so `staleTime` is
 * generous (5 min) to avoid refetch storms.
 *
 * MUST be called during a component's initialization (it calls `createAuthQuery`
 * → `useAuth` → Svelte context).
 */
export function useEquityCurve() {
	const auth = useAuth();
	return createAuthQuery<EquityCurve>(() => ({
		queryKey: queryKeys.portfolio.equity(),
		queryFn: async () => loadEquityCurve(await auth.getToken()),
		staleTime: 300_000,
		retry: 2
	}));
}
