import { createQuery, type CreateQueryResult } from '@tanstack/svelte-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { queryKeys } from '$lib/queries/keys';
import type { Notification } from '$lib/db/types';

const STALE = 60_000;
const REFETCH = 60_000;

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
			const workerUrl = import.meta.env.VITE_WORKER_URL;
			if (!workerUrl) return [];
			const token = await auth.getToken();
			if (!token) return [];
			const res = await fetch(`${workerUrl}/notifications?unread=true`, {
				headers: { Authorization: `Bearer ${token}` }
			});
			if (!res.ok) return [];
			return (await res.json()) as Notification[];
		},
		enabled: auth.isSignedIn && (getEnabled ? getEnabled() : true),
		refetchInterval: REFETCH,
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
			const workerUrl = import.meta.env.VITE_WORKER_URL;
			if (!workerUrl) return [];
			const token = await auth.getToken();
			if (!token) return [];
			const res = await fetch(`${workerUrl}/notifications?limit=50`, {
				headers: { Authorization: `Bearer ${token}` }
			});
			if (!res.ok) return [];
			return (await res.json()) as Notification[];
		},
		enabled: auth.isSignedIn && (getEnabled ? getEnabled() : true),
		refetchInterval: REFETCH,
		staleTime: STALE,
		retry: 1
	}));
}
