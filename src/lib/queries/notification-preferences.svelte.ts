import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { useQueryClient, createMutation } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import type { UserNotificationPreferences } from '$lib/db/types';
import { bff } from '$lib/api-client/index';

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
	return bff<UserNotificationPreferences>('/api/notification-preferences');
}

export async function updateLineEnabled(line_enabled: boolean): Promise<UserNotificationPreferences> {
	return bff<UserNotificationPreferences>('/api/notification-preferences', {
		method: 'PUT',
		body: { line_enabled }
	});
}

export async function updateEmailPrefs(
	patch: { email_enabled?: boolean; email_digest_enabled?: boolean },
): Promise<UserNotificationPreferences> {
	return bff<UserNotificationPreferences>('/api/notification-preferences', {
		method: 'PUT',
		body: patch
	});
}

export async function generateLineLinkCode(): Promise<{ code: string; expires_at: string }> {
	return bff<{ code: string; expires_at: string }>('/api/notification-preferences/line', {
		method: 'POST'
	});
}

export async function unlinkLine(): Promise<void> {
	await bff('/api/notification-preferences/line', { method: 'DELETE' });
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
