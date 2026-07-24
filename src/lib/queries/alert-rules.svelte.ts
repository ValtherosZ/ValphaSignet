import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { useQueryClient } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import type { AlertRule, AlertMetric, AlertOperator, AlertChannel } from '$lib/db/types';

// ---- Plain fetchers ---------------------------------------------------------

export async function fetchAlertRules(): Promise<AlertRule[]> {
	const res = await fetch('/api/alert-rules');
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
}

export async function createAlertRule(input: NewAlertRuleInput): Promise<AlertRule> {
	const res = await fetch('/api/alert-rules', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(input)
	});
	if (!res.ok) {
		const j = (await res.json().catch(() => ({}))) as { error?: string };
		throw new Error(j.error || `Failed (${res.status})`);
	}
	return res.json();
}

export async function updateAlertRule(
	id: string,
	updates: Partial<Pick<AlertRule, 'is_active' | 'threshold' | 'operator' | 'channels' | 'cooldown_minutes'>>
): Promise<AlertRule> {
	const res = await fetch('/api/alert-rules', {
		method: 'PUT',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ id, updates })
	});
	if (!res.ok) throw new Error('Failed to update rule');
	return res.json();
}

export async function deleteAlertRule(id: string): Promise<void> {
	const res = await fetch(`/api/alert-rules?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
	if (!res.ok) throw new Error('Failed to delete rule');
}

// ---- Hooks ------------------------------------------------------------------

/** Auth-scoped query for the signed-in user's alert rules. */
export function useAlertRules() {
	return createAuthQuery<AlertRule[]>(() => ({
		queryKey: queryKeys.alerts.rules(),
		queryFn: () => fetchAlertRules(),
		staleTime: 60_000,
		retry: 1
	}));
}

/**
 * Mutation helpers with optimistic updates. Each applies an optimistic
 * `setQueryData` against the auth-prefixed rules key, then refetches on
 * completion (or rolls back on error).
 */
export function useAlertRuleMutations() {
	const auth = useAuth();
	const qc = useQueryClient();
	const key = () => ['auth', auth.userId, ...queryKeys.alerts.rules()] as const;

	async function run(
		fn: () => Promise<unknown>,
		optimistic: (rows: AlertRule[]) => AlertRule[]
	) {
		const prev = qc.getQueryData<AlertRule[]>(key());
		if (prev) qc.setQueryData(key(), optimistic(prev));
		try {
			await fn();
		} catch (e) {
			qc.invalidateQueries({ queryKey: key() });
			throw e;
		} finally {
			qc.invalidateQueries({ queryKey: key() });
		}
	}

	return {
		create(input: NewAlertRuleInput) {
			return run(() => createAlertRule(input), (rows) => [
				{
					id: `tmp-${Date.now()}`,
					user_id: auth.userId ?? '',
					symbol: input.symbol.toUpperCase(),
					metric: input.metric,
					operator: input.operator,
					threshold: input.threshold,
					channels: input.channels ?? ['in_app'],
					cooldown_minutes: input.cooldown_minutes ?? 60,
					is_active: true,
					last_triggered_at: null,
					last_evaluated_value: null,
					trigger_count: 0,
					created_at: new Date().toISOString(),
					updated_at: new Date().toISOString()
				} satisfies AlertRule,
				...rows
			]);
		},
		toggleActive(id: string, isActive: boolean) {
			return run(() => updateAlertRule(id, { is_active: isActive }), (rows) =>
				rows.map((r) => (r.id === id ? { ...r, is_active: isActive } : r))
			);
		},
		remove(id: string) {
			return run(() => deleteAlertRule(id), (rows) => rows.filter((r) => r.id !== id));
		}
	};
}
