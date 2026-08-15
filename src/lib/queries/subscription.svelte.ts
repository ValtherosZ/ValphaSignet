import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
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

/**
 * Worker-first (always-warm edge read, no Vercel cold start); falls back to
 * the BFF route when the gateway isn't configured or errors.
 */
export async function fetchSubscriptionStatus(token: string | null): Promise<SubscriptionData> {
	const workerUrl = import.meta.env.VITE_WORKER_URL;
	if (workerUrl && token) {
		try {
			const res = await fetch(`${workerUrl.replace(/\/+$/, '')}/subscription`, {
				headers: { Authorization: `Bearer ${token}` },
				signal: AbortSignal.timeout(10_000)
			});
			if (res.ok) return res.json();
		} catch {
			/* fall through to BFF */
		}
	}
	const res = await fetch('/api/subscription');
	if (!res.ok) throw new Error('Failed to load subscription status');
	return res.json();
}

export function useSubscription() {
	const auth = useAuth();
	return createAuthQuery<SubscriptionData>(() => ({
		queryKey: queryKeys.subscription.status(),
		queryFn: async () => fetchSubscriptionStatus(await auth.getToken()),
		staleTime: 60_000
	}));
}
