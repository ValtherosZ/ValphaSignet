<script lang="ts">
	import { useQueryClient, useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import NotificationCard from '$lib/components/NotificationCard.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useUnreadNotifications, useAllNotifications } from '$lib/queries/notifications.svelte';
	import { queryKeys } from '$lib/queries/keys';
	import { bff } from '$lib/api-client/index';
	import { toast } from 'svelte-sonner';
	import type { Notification } from '$lib/db/types';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import { t } from '$lib/i18n';
	import CheckCheck from '@lucide/svelte/icons/check-check';
	import Trash2 from '@lucide/svelte/icons/trash-2';

	const auth = useAuth();
	const qc = useQueryClient();

	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));

	let view = $state<'unread' | 'all'>('unread');

	const unreadQ = useUnreadNotifications(() => view === 'unread');
	const allQ = useAllNotifications(() => view === 'all');

	const query = $derived(view === 'unread' ? unreadQ : allQ);
	const items = $derived(query.data ?? []);
	const unreadCount = $derived(items.filter((n) => !n.is_read).length);
	const readCount = $derived(items.filter((n) => n.is_read).length);

	// Mark-read is a minor toggle: silent on success, toast on failure.
	async function markAllRead() {
		const key = view === 'unread' ? queryKeys.notifications.unread() : queryKeys.notifications.allItems();
		const prev = qc.getQueryData<Notification[]>(key);
		if (prev) qc.setQueryData(key, prev.map((n) => ({ ...n, is_read: true })));
		try {
			await bff('/api/notifications', {
				method: 'PUT',
				body: { markAllRead: true }
			});
		} catch {
			if (prev) qc.setQueryData(key, prev);
			toast.error("Couldn't mark notifications as read.");
		} finally {
			qc.invalidateQueries({ queryKey: queryKeys.notifications.all });
		}
	}

	function activeKey() {
		return view === 'unread' ? queryKeys.notifications.unread() : queryKeys.notifications.allItems();
	}

	// Hover-dismiss one row (works on unread too — explicit user action).
	async function dismissOne(n: Notification) {
		const key = activeKey();
		const prev = qc.getQueryData<Notification[]>(key);
		if (prev) qc.setQueryData(key, prev.filter((x) => x.id !== n.id));
		try {
			await bff(`/api/notifications?id=${encodeURIComponent(n.id)}`, { method: 'DELETE' });
		} catch {
			if (prev) qc.setQueryData(key, prev);
			toast.error("Couldn't dismiss the notification.");
		} finally {
			qc.invalidateQueries({ queryKey: queryKeys.notifications.all });
		}
	}

	// Clear every READ row in one click.
	async function clearRead() {
		const key = activeKey();
		const prev = qc.getQueryData<Notification[]>(key);
		if (prev) qc.setQueryData(key, prev.filter((n) => !n.is_read));
		try {
			await bff('/api/notifications?read=all', { method: 'DELETE' });
		} catch {
			if (prev) qc.setQueryData(key, prev);
			toast.error("Couldn't clear read notifications.");
		} finally {
			qc.invalidateQueries({ queryKey: queryKeys.notifications.all });
		}
	}

	async function clickNotification(n: Notification) {
		if (!n.is_read) {
			const key = view === 'unread' ? queryKeys.notifications.unread() : queryKeys.notifications.allItems();
			const prev = qc.getQueryData<Notification[]>(key);
			if (prev) qc.setQueryData(key, prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
			try {
				await bff('/api/notifications', {
					method: 'PUT',
					body: { id: n.id }
				});
			} catch {
				if (prev) qc.setQueryData(key, prev);
				toast.error("Couldn't sync the read state — it may show as unread again.");
			} finally {
				qc.invalidateQueries({ queryKey: queryKeys.notifications.all });
			}
		}
		if (n.action_url) goto(n.action_url);
	}

	function relativeTime(iso: string): string {
		const then = new Date(iso).getTime();
		if (Number.isNaN(then)) return '';
		const mins = Math.round((Date.now() - then) / 60_000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins}m ago`;
		const hrs = Math.round(mins / 60);
		if (hrs < 24) return `${hrs}h ago`;
		return `${Math.round(hrs / 24)}d ago`;
	}
</script>
<svelte:head>
	<title>{$t('page.notifications.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<div class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-semibold">{$t('page.notifications.title')}</h1>
			<p class="text-sm text-muted-foreground">
				{unreadCount} unread{unreadCount === 1 ? '' : 's'}
			</p>
		</div>
		<div class="flex items-center gap-2">
			<!-- Unread / All toggle -->
			<div class="flex rounded-md border">
				<button
					type="button"
					class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors {view === 'unread'
						? 'bg-foreground text-background'
						: 'text-muted-foreground hover:text-foreground'}"
					onclick={() => (view = 'unread')}
				>
					Unread
				</button>
				<button
					type="button"
					class="rounded-md px-3 py-1.5 text-xs font-medium transition-colors {view === 'all'
						? 'bg-foreground text-background'
						: 'text-muted-foreground hover:text-foreground'}"
					onclick={() => (view = 'all')}
				>
					All
				</button>
			</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if unreadCount > 0}
				<Button variant="outline" size="sm" onclick={markAllRead}>
					<CheckCheck class="h-3.5 w-3.5" />
					{$t('page.notifications.markAllRead')}
				</Button>
			{/if}
			{#if readCount > 0}
				<Button variant="outline" size="sm" onclick={clearRead}>
					<Trash2 class="h-3.5 w-3.5" />
					{$t('page.notifications.clearRead')}
				</Button>
			{/if}
			</div>
		</div>
	</div>

	{#if !auth.isSignedIn}
		<Card>
			<CardContent class="py-12 text-center text-sm text-muted-foreground">
				Sign in to view your notifications.
			</CardContent>
		</Card>
	{:else if query.isLoading}
		<ShimmerPreload label="Loading notifications" cards={4} />
	{:else if query.isError}
		<Card>
			<CardContent class="py-12 text-center text-sm text-muted-foreground">
				Couldn't load notifications.
				<button class="ml-1 underline" onclick={() => query.refetch()}>Retry</button>
			</CardContent>
		</Card>
	{:else if items.length === 0}
		<Card>
			<CardContent class="flex flex-col items-center gap-2 py-16">
				<CircleCheck class="h-8 w-8 text-muted-foreground/60" />
				<p class="text-sm text-muted-foreground">
					{view === 'unread'
						? $t('page.notifications.empty')
						: $t('page.notifications.emptyAll')}
				</p>
			</CardContent>
		</Card>
	{:else}
		<div class="flex flex-col gap-3">
			{#each items as n (n.id)}
				<div class="transition-opacity {!n.is_read ? '' : 'opacity-60'}">
					<NotificationCard
						{n}
						time={n.created_at ? relativeTime(n.created_at) : undefined}
						onclick={clickNotification}
						ondismiss={dismissOne}
					/>
				</div>
			{/each}
		</div>
	{/if}
</div>
