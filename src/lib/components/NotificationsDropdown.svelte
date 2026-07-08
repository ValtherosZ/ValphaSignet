<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import * as Popover from '$lib/components/ui/popover';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import type { Notification } from '$lib/db/types';
	import Bell from '@lucide/svelte/icons/bell';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import Info from '@lucide/svelte/icons/info';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	const auth = useAuth();

	const query = createQuery<Notification[]>(() => ({
		queryKey: ['notifications', 'unread', 'dropdown'],
		queryFn: async () => {
			if (!auth.isSignedIn) return [];
			const res = await fetch('/api/notifications?unread=true');
			if (!res.ok) return [];
			return (await res.json()) as Notification[];
		},
		enabled: auth.isSignedIn,
		refetchInterval: 30_000,
		staleTime: 30_000,
		retry: 1
	}));

	const items = $derived(query.data ?? []);
	const unread = $derived(items.length);

	type Accent = { border: string; icon: string; iconEl: typeof Info };
	function accentFor(n: Notification): Accent {
		if (n.type === 'big_move') {
			const isGain = (n.current_value ?? 0) >= 0;
			return {
				border: isGain ? 'border-l-emerald-500' : 'border-l-red-500',
				icon: isGain ? 'text-emerald-500' : 'text-red-500',
				iconEl: isGain ? TrendingUp : TrendingDown
			};
		}
		if (n.type === 'daily_digest') {
			return {
				border: 'border-l-orange-500',
				icon: 'text-orange-500',
				iconEl: Sparkles
			};
		}
		const s = (n.severity ?? '').toLowerCase();
		if (s === 'critical' || s === 'danger')
			return { border: 'border-l-red-500', icon: 'text-red-500', iconEl: TriangleAlert };
		if (s === 'warning')
			return { border: 'border-l-amber-500', icon: 'text-amber-500', iconEl: TriangleAlert };
		if (s === 'success' || s === 'healthy')
			return { border: 'border-l-emerald-500', icon: 'text-emerald-500', iconEl: CircleCheck };
		return { border: 'border-l-orange-500', icon: 'text-orange-500', iconEl: Info };
	}

	function fmtVal(n: number | null): string {
		return n == null ? '' : Number.isInteger(n) ? String(n) : n.toFixed(2);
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
						{@const a = accentFor(n)}
						{@const Icon = a.iconEl}
						<a
							href={n.action_url ?? `/stock/${n.symbol}`}
							class="group flex items-start gap-2 rounded-md border-l-[3px] {a.border}
								bg-card px-2.5 py-2 transition-colors hover:bg-accent"
						>
							<Icon class="mt-0.5 size-4 shrink-0 {a.icon}" />
							<div class="min-w-0 flex-1">
								<div class="flex items-center justify-between gap-1">
									{#if n.symbol}
										<span class="text-sm font-semibold">{n.symbol}</span>
									{/if}
									{#if n.current_value !== null}
										<span class="shrink-0 text-xs font-medium tabular-nums {a.icon}">
											{fmtVal(n.current_value)}
										</span>
									{/if}
								</div>
								<p class="truncate text-xs text-muted-foreground">{n.title}</p>
								<p class="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground/80">
									{n.message}
								</p>
								{#if n.created_at}
									<span class="mt-0.5 block text-[10px] text-muted-foreground/60">
										{relativeTime(n.created_at)}
									</span>
								{/if}
							</div>
							<ChevronRight
								class="mt-0.5 size-3.5 shrink-0 text-muted-foreground/40 transition-colors
									group-hover:text-foreground"
							/>
						</a>
					{/each}
				</div>
			{/if}
		</div>
	</Popover.Content>
</Popover.Root>
