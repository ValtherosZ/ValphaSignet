<script lang="ts">
	import * as Popover from '$lib/components/ui/popover';
	import { useUnreadNotifications } from '$lib/queries/notifications.svelte';
	import type { Notification } from '$lib/db/types';
	import Bell from '@lucide/svelte/icons/bell';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import NotificationCard from '$lib/components/NotificationCard.svelte';
	import { goto } from '$app/navigation';

	const query = useUnreadNotifications();

	const items = $derived(query.data ?? []);
	const unread = $derived(items.length);

	function open(n: Notification): void {
		goto(n.action_url ?? `/stock/${n.symbol}`);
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

<Popover.Root>
	<Popover.Trigger
		class="relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
		aria-label="Notifications"
	>
		<Bell class="h-5 w-5" />
		{#if unread > 0}
			<span
				class="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white"
			>
				{unread > 9 ? '9+' : unread}
			</span>
		{/if}
	</Popover.Trigger>
	<Popover.Content align="end" class="w-80 p-0">
		<div class="flex items-center justify-between border-b px-3 py-2">
			<span class="text-sm font-semibold">Notifications</span>
			<a
				href="/notifications"
				class="text-xs text-muted-foreground hover:text-foreground hover:underline"
			>
				View all →
			</a>
		</div>

		<div class="max-h-[360px] overflow-y-auto p-1.5">
			{#if query.isLoading}
				<div class="px-1 py-3 text-center">
					<span class="shimmer text-sm text-muted-foreground">Loading…</span>
				</div>
			{:else if query.isError}
				<p class="px-1 py-3 text-center text-xs text-muted-foreground">Couldn't load notifications.</p>
			{:else if unread === 0}
				<div class="flex flex-col items-center gap-1 px-1 py-6 text-center">
					<CircleCheck class="h-6 w-6 text-muted-foreground/60" />
					<p class="text-sm text-muted-foreground">You're all caught up</p>
				</div>
		{:else}
			<div class="flex flex-col gap-1">
				{#each items as n (n.id)}
					<NotificationCard
						{n}
						compact
						time={n.created_at ? relativeTime(n.created_at) : undefined}
						onclick={open}
					/>
				{/each}
			</div>
		{/if}
		</div>
	</Popover.Content>
</Popover.Root>
