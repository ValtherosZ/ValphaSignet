/**
 * Single optimistic-mutation path for the app.
 *
 * Replaces the five competing patterns (hand-rolled setQueryData+rollback,
 * per-domain `run()` copy-pastes, raw fetch + silent catch) with one flow:
 *
 *   snapshot → optimistic write → mutate()
 *     success: invalidate keys → optional success toast
 *     error:   rollback → invalidate keys → limitToast | error toast
 *
 * It RESOLVES to `{ ok, data, error }` instead of rejecting, so a caller that
 * forgets `.catch` can never produce an unhandled rejection — feedback is
 * centralized here. Tier-limit rejections route through `limitToast`
 * (Upgrade action) automatically.
 *
 * Toast policy (app-wide): major actions (create/delete/close/edit money)
 * pass `successToast`; minor toggles (pause, mark-read, reorder, note-save)
 * stay silent on success and only toast on failure.
 */
import { toast } from 'svelte-sonner';
import { getQueryClient } from '$lib/queries/query-client';
import { isLimitError, limitToast } from '$lib/limit-utils';

export interface RunMutationOptions {
	/** Primary query key to optimistically update + invalidate (auth-prefixed). */
	queryKey: readonly unknown[];
	/** Apply the optimistic change to the previous cached value. */
	optimistic?: (prev: any) => any;
	/** Extra query keys invalidated after success or failure (e.g. quotes). */
	invalidateExtra?: readonly (readonly unknown[])[];
	/** Success toast text; omit for silent success on minor actions. */
	successToast?: string;
	/** Friendly error toast text; falls back to the server's message. */
	errorToast?: string;
}

export interface RunMutationResult<T> {
	ok: boolean;
	data: T | null;
	error: unknown;
}

export async function runMutation<T = unknown>(
	opts: RunMutationOptions,
	mutate: () => Promise<T>
): Promise<RunMutationResult<T>> {
	const qc = getQueryClient();
	const key = opts.queryKey;
	const hasOptimistic = typeof opts.optimistic === 'function';
	const prev = hasOptimistic ? qc.getQueryData<any>(key) : undefined;
	if (hasOptimistic && prev !== undefined) qc.setQueryData(key, opts.optimistic!(prev));

	const invalidateAll = () =>
		Promise.all([
			qc.invalidateQueries({ queryKey: key }),
			...(opts.invalidateExtra ?? []).map((k) => qc.invalidateQueries({ queryKey: k }))
		]);

	try {
		const data = await mutate();
		await invalidateAll();
		if (opts.successToast) toast.success(opts.successToast);
		return { ok: true, data, error: null };
	} catch (e) {
		// Rollback the optimistic write, then refresh from the server.
		if (hasOptimistic && prev !== undefined) qc.setQueryData(key, prev);
		await invalidateAll();
		const msg = e instanceof Error ? e.message : 'Something went wrong. Please try again.';
		if (isLimitError(msg)) limitToast(msg);
		else toast.error(opts.errorToast ?? msg);
		return { ok: false, data: null, error: e };
	}
}
