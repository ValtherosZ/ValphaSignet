import { createQuery, type CreateQueryResult } from '@tanstack/svelte-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { queryKeys } from '$lib/queries/keys';
import type { Notification } from '$lib/db/types';
import { worker, workerConfigured } from '$lib/api-client/index';
import { reportDiagnostic } from '$lib/diagnostics';

const STALE = 60_000;
/** Visible-tab poll: 30s so server-created rule rows surface fast even for
 * symbols outside the WS cap (RuleHitWatcher covers streamed symbols live). */
const REFETCH = 30_000;
/** Hidden tabs poll the badge at half rate — nothing is watching the UI. */
const REFETCH_HIDDEN = 120_000;

/** Visibility-aware poll cadence (Yahoo-style: slow while hidden, normal when visible). */
function notificationsInterval(): number {
	return typeof document !== 'undefined' && document.hidden ? REFETCH_HIDDEN : REFETCH;
}

/**
 * Shared unread-notifications query. All callers (NotificationWatcher,
 * NotificationsDropdown, notifications page) share ONE TanStack Query key
 * (`queryKeys.notifications.unread()`) so only a single network request
 * fires regardless of how many components need the data.
 *
 * The optional `getEnabled` accessor lets the notifications page disable
 * the unread query when the user is viewing "all" (and vice-versa).
 */
export function useUnreadNotifications(
	getEnabled?: () => boolean
): CreateQueryResult<Notification[]> {
	const auth = useAuth();
	return createQuery<Notification[]>(() => ({
		queryKey: queryKeys.notifications.unread(),
		queryFn: async () => {
			if (!auth.isSignedIn) return [];
			if (!workerConfigured()) return [];
			const token = await auth.getToken();
			if (!token) return [];
			// SDK transport; graceful [] on failure (badge semantics) — but
			// leave a diagnostic trail so an outage doesn't read as "no unread".
			try {
				return await worker<Notification[]>('/notifications?unread=true', token);
			} catch (err) {
				reportDiagnostic(
					'notifications-fetch-failed',
					err instanceof Error ? err.message : String(err)
				);
				return [];
			}
		},
		enabled: auth.isSignedIn && (getEnabled ? getEnabled() : true),
		refetchInterval: notificationsInterval,
		staleTime: STALE,
		retry: 1
	}));
}

/**
 * Shared all-notifications query. Keyed via `queryKeys.notifications.allItems()`.
 */
export function useAllNotifications(
	getEnabled?: () => boolean
): CreateQueryResult<Notification[]> {
	const auth = useAuth();
	return createQuery<Notification[]>(() => ({
		queryKey: queryKeys.notifications.allItems(),
		queryFn: async () => {
			if (!auth.isSignedIn) return [];
			if (!workerConfigured()) return [];
			const token = await auth.getToken();
			if (!token) return [];
			try {
				return await worker<Notification[]>('/notifications?limit=50', token);
			} catch {
				return [];
			}
		},
		enabled: auth.isSignedIn && (getEnabled ? getEnabled() : true),
		refetchInterval: notificationsInterval,
		staleTime: STALE,
		retry: 1
	}));
}

