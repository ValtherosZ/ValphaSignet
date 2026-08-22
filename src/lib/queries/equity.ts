import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { queryKeys } from '$lib/queries/keys';
import type { EquityPoint } from '$lib/charts/equity-series';
import type { ClosedTrade } from '$lib/db/types';

/**
 * Minimal trade shape — `closed_at`/`pnl`/`symbol` are always present
 * (buildEquitySeries + analytics metrics); the table columns are optional so
 * stale cached 3-column responses can't crash /analytics mid-rollout.
 */
export type EquityTrade = Pick<ClosedTrade, 'closed_at' | 'pnl' | 'symbol'> &
	Partial<Pick<ClosedTrade, 'entry_price' | 'exit_price' | 'quantity' | 'pnl_percent'>>;

/** Wire form of the daily equity series (dates ISO-stringified over JSON). */
export interface EquityPointWire {
	date: string;
	deposits: number;
	realizedPnl: number;
}

/**
 * PERF-2 digest returned by `/api/equity`: the server folds ALL events into a
 * daily series (O(days)) and caps trade rows at the latest 500 — the payload
 * no longer grows linearly with lifetime trade count.
 */
export interface EquityCurve {
	/** Daily forward-filled equity series (dates revived to Date). */
	series: EquityPoint[];
	/** Latest 500 closed trades, newest first (table + per-trade sparklines). */
	trades: EquityTrade[];
	/** True lifetime closed-trade count (may exceed `trades.length`). */
	totalTrades: number;
}

interface EquityDigestWire {
	series: EquityPointWire[];
	trades: EquityTrade[];
	totalTrades: number;
}

async function loadEquityCurve(): Promise<EquityCurve> {
	// SDK transport: uniform timeouts + ApiError on failures.
	const { bff } = await import('$lib/api-client/index');
	const data = await bff<EquityDigestWire>('/api/equity');
	return {
		series: Array.isArray(data.series)
			? data.series.map((p) => ({
					date: new Date(p.date),
					deposits: p.deposits,
					realizedPnl: p.realizedPnl
				}))
			: [],
		trades: Array.isArray(data.trades) ? data.trades : [],
		totalTrades: typeof data.totalTrades === 'number' ? data.totalTrades : (data.trades?.length ?? 0)
	};
}

/**
 * Auth-aware analytics digest. Historical data rarely changes, so `staleTime`
 * is generous (5 min) to avoid refetch storms.
 *
 * MUST be called during a component's initialization (it calls `createAuthQuery`
 * → `useAuth` → Svelte context).
 */
export function useEquityCurve() {
	const auth = useAuth();
	return createAuthQuery<EquityCurve>(() => ({
		queryKey: queryKeys.portfolio.equity(),
		queryFn: () => loadEquityCurve(),
		staleTime: 300_000
	}));
}
