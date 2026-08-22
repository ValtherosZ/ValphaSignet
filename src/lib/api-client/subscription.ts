/** Subscription status + tier limits (worker-first, BFF fallback). */
import { withFallback } from './index';
import type { SubscriptionData } from '$lib/queries/subscription.svelte';

export function subscriptionStatus(token: string | null): Promise<SubscriptionData> {
	return withFallback<SubscriptionData>('/subscription', token, '/api/subscription');
}
