import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { useQueryClient, createMutation } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import type { UserNotificationPreferences } from '$lib/db/types';

// ---- Plain fetchers ---------------------------------------------------------

/**
 * Worker-first GET (always-warm edge read); falls back to the BFF route when
 * the gateway isn't configured, the caller isn't signed in, or it errors.
 * Writes (PUT below) intentionally stay on the BFF.
 */
export async function fetchNotificationPreferences(
	token: string | null = null
): Promise<UserNotificationPreferences> {
	const workerUrl = import.meta.env.VITE_WORKER_URL;
	if (workerUrl && token) {
		try {
			const res = await fetch(`${workerUrl.replace(/\/+$/, '')}/notification-preferences`, {
				headers: { Authorization: `Bearer ${token}` },
				signal: AbortSignal.timeout(10_000)
			});
			if (res.ok) return res.json();
		} catch {
			/* fall through to BFF */
		}
	}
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
	const auth = useAuth();
	return createAuthQuery<UserNotificationPreferences>(() => ({
		queryKey: queryKeys.preferences.notifications(),
		queryFn: async () => fetchNotificationPreferences(await auth.getToken()),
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
