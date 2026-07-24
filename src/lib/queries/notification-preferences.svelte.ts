import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { useQueryClient, createMutation } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import type { UserNotificationPreferences } from '$lib/db/types';

// ---- Plain fetchers ---------------------------------------------------------

export async function fetchNotificationPreferences(): Promise<UserNotificationPreferences> {
	const res = await fetch('/api/notification-preferences');
	if (!res.ok) throw new Error('Failed to load notification preferences');
	return res.json();
}

export async function updateLineEnabled(line_enabled: boolean): Promise<UserNotificationPreferences> {
	const res = await fetch('/api/notification-preferences', {
		method: 'PUT',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ line_enabled }),
	});
	if (!res.ok) throw new Error('Failed to update preferences');
	return res.json();
}

export async function updateEmailPrefs(
	patch: { email_enabled?: boolean; email_digest_enabled?: boolean },
): Promise<UserNotificationPreferences> {
	const res = await fetch('/api/notification-preferences', {
		method: 'PUT',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(patch),
	});
	if (!res.ok) throw new Error('Failed to update email preferences');
	return res.json();
}

export async function generateLineLinkCode(): Promise<{ code: string; expires_at: string }> {
	const res = await fetch('/api/notification-preferences/line', { method: 'POST' });
	if (!res.ok) throw new Error('Failed to generate code');
	return res.json();
}

export async function unlinkLine(): Promise<void> {
	const res = await fetch('/api/notification-preferences/line', { method: 'DELETE' });
	if (!res.ok) throw new Error('Failed to unlink LINE account');
}

// ---- Hooks ------------------------------------------------------------------

export function useNotificationPreferences() {
	return createAuthQuery<UserNotificationPreferences>(() => ({
		queryKey: queryKeys.preferences.notifications(),
		queryFn: () => fetchNotificationPreferences(),
		staleTime: 60_000,
	}));
}

export function useNotificationPreferencesMutations() {
	const auth = useAuth();
	const qc = useQueryClient();

	const key = () => ['auth', auth.userId, ...queryKeys.preferences.notifications()] as const;

	function invalidate() {
		qc.invalidateQueries({ queryKey: key() });
	}

	return {
		toggleLine: createMutation(() => ({
			mutationFn: (enabled: boolean) => updateLineEnabled(enabled),
			onSuccess: (data: UserNotificationPreferences) => qc.setQueryData(key(), data),
		})),

		toggleEmail: createMutation(() => ({
			mutationFn: (patch: { email_enabled?: boolean; email_digest_enabled?: boolean }) =>
				updateEmailPrefs(patch),
			onSuccess: (data: UserNotificationPreferences) => qc.setQueryData(key(), data),
		})),

		genLinkCode: createMutation(() => ({
			mutationFn: () => generateLineLinkCode(),
		})),

		unlink: createMutation(() => ({
			mutationFn: () => unlinkLine(),
			onSuccess: () => invalidate(),
		})),
	};
}
