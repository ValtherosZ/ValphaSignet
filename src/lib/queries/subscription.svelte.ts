import { createAuthQuery } from '$lib/queries/create-auth-query';
import { queryKeys } from '$lib/queries/keys';
import type { SubscriptionStatus } from '$lib/db/types';

/** Per-tier limits (null = unlimited; Infinity serializes as null). */
export interface TierLimits {
	positions: number | null;
	watchlist: number | null;
	alertRules: number | null;
}

export interface SubscriptionData {
	status: SubscriptionStatus;
	limits?: TierLimits;
}

export async function fetchSubscriptionStatus(): Promise<SubscriptionData> {
	const res = await fetch('/api/subscription');
	if (!res.ok) throw new Error('Failed to load subscription status');
	return res.json();
}

export function useSubscription() {
	return createAuthQuery<SubscriptionData>(() => ({
		queryKey: queryKeys.subscription.status(),
		queryFn: () => fetchSubscriptionStatus(),
		staleTime: 60_000,
	}));
}
