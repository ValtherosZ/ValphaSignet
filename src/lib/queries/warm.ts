import { createMutation, useQueryClient, type CreateMutationResult } from '@tanstack/svelte-query';

export interface WarmResult {
	/** True when the call reached the engine and returned a non-error shape. */
	ok: boolean;
	/** Number of symbols refreshed from Finnhub. */
	fresh?: number;
	/** Number of symbols that failed to refresh. */
	failed?: number;
	/** Wall-clock duration of the engine refresh call, in milliseconds. */
	ms?: number;
	/** True when the engine skipped the refresh (e.g. market closed + cache fresh). */
	skipped?: boolean;
	/** Reason for skipping, when `skipped` is true. */
	reason?: string;
	/** Error message when `ok` is false. */
	error?: string;
}

async function triggerWarm(): Promise<WarmResult> {
	const res = await fetch('/api/warm/trigger', { method: 'POST' });
	return res.json() as Promise<WarmResult>;
}

/**
 * Mutation wrapper for the dashboard Refresh button. On a successful (ok=true,
 * not skipped) refresh, invalidate all `['quotes']` queries so the
 * portfolio/holdings views that consume cached quotes refetch automatically.
 * Returns the standard svelte-query mutation result.
 *
 * MUST be called during a component's initialisation (calls `useQueryClient`
 * → Svelte `getContext`).
 */
export function useWarmMutation(): CreateMutationResult<WarmResult, Error, void> {
	const queryClient = useQueryClient();
	return createMutation<WarmResult, Error, void>(() => ({
		mutationFn: triggerWarm,
		onSuccess: (data) => {
			if (data.ok && !data.skipped) {
				void queryClient.invalidateQueries({ queryKey: ['quotes'] });
			}
		}
	}));
}
