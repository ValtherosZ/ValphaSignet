import { createAuthQuery } from '$lib/queries/create-auth-query';
import { queryKeys } from '$lib/queries/keys';
import { POLL } from '$lib/config/polling';
import type { BalanceEntry } from '$lib/db/types';

export async function loadBalanceEntries(
	fetchFn: typeof fetch = fetch
): Promise<BalanceEntry[]> {
	const res = await fetchFn('/api/assets?section=balances');
	if (!res.ok) throw new Error('Failed to load balance entries');
	const data = (await res.json()) as { entries?: BalanceEntry[] } | BalanceEntry[];
	return Array.isArray(data) ? data : (data.entries ?? []);
}

/**
 * Auth-aware balance-entries query. Keyed under `['auth', userId, ...balanceEntries]`
 * via `createAuthQuery` (matches `usePortfolio`). Disabled until signed in.
 * MUST be called during a component's initialization.
 */
export function useBalanceEntries() {
	return createAuthQuery<BalanceEntry[]>((_userId) => {
		return {
			queryKey: queryKeys.portfolio.balanceEntries(),
			queryFn: () => loadBalanceEntries(),
			staleTime: POLL.portfolio,
			retry: 2,
		};
	});
}
