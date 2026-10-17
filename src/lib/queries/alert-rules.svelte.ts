import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { queryKeys } from '$lib/queries/keys';
import { runMutation } from './run-mutation';
import type { AlertRule, AlertMetric, AlertOperator, AlertChannel } from '$lib/db/types';

// ---- Plain fetchers ---------------------------------------------------------

const workerUrl = import.meta.env.VITE_WORKER_URL;

function arUrl(path: string): string {
	return workerUrl ? `${workerUrl.replace(/\/+$/, '')}${path}` : path;
}

function arHeaders(token: string | null): Record<string, string> {
	return workerUrl && token
		? { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }
		: { 'content-type': 'application/json' };
}

const AR_TIMEOUT_MS = 10_000;

export async function fetchAlertRules(token: string | null): Promise<AlertRule[]> {
	const res = await fetch(arUrl('/alert-rules'), { headers: arHeaders(token), signal: AbortSignal.timeout(AR_TIMEOUT_MS) });
	if (!res.ok) throw new Error('Failed to load alert rules');
	return res.json();
}

export interface NewAlertRuleInput {
	symbol: string;
	metric: AlertMetric;
	operator: AlertOperator;
	threshold: number;
	channels?: AlertChannel[];
	cooldown_minutes?: number;
	one_shot?: boolean;
}

export async function createAlertRule(token: string | null, input: NewAlertRuleInput): Promise<AlertRule> {
	const res = await fetch(arUrl('/alert-rules'), {
		method: 'POST',
		headers: arHeaders(token),
		body: JSON.stringify(input),
		signal: AbortSignal.timeout(AR_TIMEOUT_MS)
	});
	if (!res.ok) {
		const j = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(j.error || `Failed (${res.status})`);
	}
	return res.json();
}

export async function updateAlertRule(
	token: string | null,
	id: string,
	updates: Partial<Pick<AlertRule, 'is_active' | 'threshold' | 'operator' | 'channels' | 'cooldown_minutes'>>
): Promise<AlertRule> {
	const res = await fetch(arUrl('/alert-rules'), {
		method: 'PUT',
		headers: arHeaders(token),
		body: JSON.stringify({ id, updates }),
		signal: AbortSignal.timeout(AR_TIMEOUT_MS)
	});
	if (!res.ok) throw new Error('Failed to update rule');
	return res.json();
}

export async function deleteAlertRule(token: string | null, id: string): Promise<void> {
	const res = await fetch(arUrl(`/alert-rules?id=${encodeURIComponent(id)}`), {
		method: 'DELETE',
		headers: arHeaders(token),
		signal: AbortSignal.timeout(AR_TIMEOUT_MS),
	});
	if (!res.ok) throw new Error('Failed to delete rule');
}

// ---- Hooks ------------------------------------------------------------------

/** Auth-scoped query for the signed-in user's alert rules. `placeholderData`
 *  keeps the previous list visible while a refetch runs (no flash on toggle). */
export function useAlertRules() {
	const auth = useAuth();
	return createAuthQuery<AlertRule[]>(() => ({
		queryKey: queryKeys.alerts.rules(),
		queryFn: async () => fetchAlertRules(await auth.getToken()),
		staleTime: 60_000,
		retry: 1,
		placeholderData: (prev: AlertRule[] | undefined) => prev
	}));
}

/**
 * Mutation helpers with optimistic updates via the shared runMutation flow.
 * Success toasts only for major actions (create/delete); the pause/resume
 * toggle stays silent when it succeeds and toasts on failure.
 */
export function useAlertRuleMutations() {
	const auth = useAuth();
	const key = () => ['auth', auth.userId, ...queryKeys.alerts.rules()] as const;

	return {
		create(input: NewAlertRuleInput) {
			return runMutation<AlertRule>(
				{
					queryKey: key(),
					optimistic: (rows: AlertRule[]) => [
						{
							// Stable optimistic id — a Date.now() id remounted the row in
							// keyed {#each} blocks every render until refetch resolved.
							id: 'tmp-new-rule',
							user_id: auth.userId ?? '',
							symbol: input.symbol.toUpperCase(),
							metric: input.metric,
							operator: input.operator,
							threshold: input.threshold,
							channels: input.channels ?? ['in_app'],
							cooldown_minutes: input.cooldown_minutes ?? 60,
							one_shot: input.one_shot ?? false,
							is_active: true,
							last_triggered_at: null,
							last_evaluated_value: null,
							trigger_count: 0,
							created_at: new Date().toISOString(),
							updated_at: new Date().toISOString()
						} satisfies AlertRule,
						...rows
					],
					successToast: `Alert created for ${input.symbol.toUpperCase()}`,
					errorToast: "Couldn't create alert"
				},
				async () => createAlertRule(await auth.getToken(), input)
			);
		},
		toggleActive(id: string, isActive: boolean) {
			return runMutation(
				{
					queryKey: key(),
					optimistic: (rows: AlertRule[]) =>
						rows.map((r) => (r.id === id ? { ...r, is_active: isActive } : r)),
					errorToast: isActive ? 'Failed to resume rule' : 'Failed to pause rule'
				},
				async () => updateAlertRule(await auth.getToken(), id, { is_active: isActive })
			);
		},
		remove(id: string) {
			return runMutation(
				{
					queryKey: key(),
					optimistic: (rows: AlertRule[]) => rows.filter((r) => r.id !== id),
					successToast: 'Alert rule deleted',
					errorToast: "Couldn't delete rule"
				},
				async () => deleteAlertRule(await auth.getToken(), id)
			);
		}
	};
}
