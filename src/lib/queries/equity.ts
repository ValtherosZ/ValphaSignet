import { createAuthQuery } from '$lib/queries/create-auth-query';
import { queryKeys } from '$lib/queries/keys';
import type { BalanceEntry, ClosedTrade } from '$lib/db/types';

/** Minimal trade shape — only what buildEquitySeries + analytics metrics read. */
export type EquityTrade = Pick<ClosedTrade, 'closed_at' | 'pnl' | 'symbol'>;
/** Minimal entry shape — only what buildEquitySeries reads (deposit/withdrawal). */
export type EquityEntry = Pick<BalanceEntry, 'date' | 'type' | 'amount'>;

export interface EquityCurve {
	trades: EquityTrade[];
	entries: EquityEntry[];
}

async function loadEquityCurve(): Promise<EquityCurve> {
	const res = await fetch('/api/equity');
	if (!res.ok) throw new Error('Failed to load equity curve');
	return (await res.json()) as EquityCurve;
}

/**
 * Auth-aware equity-curve query. Fetches ALL closed trades + balance entries
 * (cap 10k) with minimal columns from `/api/equity` — complete history at a
 * payload comparable to the old capped fetch. Historical data rarely changes,
 * so `staleTime` is generous (5 min) to avoid refetch storms.
 *
 * MUST be called during a component's initialization (it calls `createAuthQuery`
 * → `useAuth` → Svelte context).
 */
export function useEquityCurve() {
	return createAuthQuery<EquityCurve>(() => ({
		queryKey: queryKeys.portfolio.equity(),
		queryFn: () => loadEquityCurve(),
		staleTime: 300_000,
		retry: 2
	}));
}
