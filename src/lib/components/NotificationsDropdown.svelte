<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import * as Popover from '$lib/components/ui/popover';
	import { Alert, AlertTitle, AlertDescription } from '$lib/components/ui/alert';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import type { Notification } from '$lib/db/types';
	import Bell from '@lucide/svelte/icons/bell';
	import Info from '@lucide/svelte/icons/info';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';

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

	type SeverityLook = { icon: typeof Info; variant: 'default' | 'destructive'; cls: string };
	function lookFor(n: Notification): SeverityLook {
		// Daily digest gets a distinct Sparkles icon.
		if (n.type === 'daily_digest') {
			return { icon: Sparkles, variant: 'default', cls: 'text-chart-2' };
		}
		// Big-move alerts: TrendingUp for gains, TrendingDown for losses.
		if (n.type === 'big_move') {
			const isGain = (n.current_value ?? 0) >= 0;
			return {
				icon: isGain ? TrendingUp : TrendingDown,
				variant: isGain ? 'default' : 'destructive',
				cls: isGain ? 'text-emerald-500' : 'text-red-500'
			};
		}
		const s = (n.severity ?? '').toLowerCase();
		if (s === 'critical' || s === 'danger')
			return { icon: TriangleAlert, variant: 'destructive', cls: 'text-red-500' };
		if (s === 'warning')
			return { icon: TriangleAlert, variant: 'default', cls: 'text-amber-500' };
		if (s === 'success' || s === 'healthy')
			return { icon: CircleCheck, variant: 'default', cls: 'text-emerald-500' };
		return { icon: Info, variant: 'default', cls: 'text-muted-foreground' };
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
		const days = Math.round(hrs / 24);
		return `${days}d ago`;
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
				class="text-xs text-muted-underline text-muted-foreground hover:text-foreground hover:underline"
			>
				View all →
			</a>
		</div>

		<div class="max-h-[360px] overflow-y-auto p-2">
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
				<div class="flex flex-col gap-2">
					{#each items as n (n.id)}
						{@const look = lookFor(n)}
						{@const Icon = look.icon}
						<Alert variant={look.variant} class="gap-1">
							<Icon class={look.cls} />
							<AlertTitle class="text-sm font-medium">
								{n.symbol} · {n.title}
							</AlertTitle>
							<AlertDescription class="text-xs">
								{n.message}
								{#if n.current_value !== null && n.threshold_value !== null}
									<span class="mt-0.5 block tabular-nums text-muted-foreground">
										{fmtVal(n.current_value)} vs {fmtVal(n.threshold_value)}
									</span>
								{/if}
								{#if n.created_at}
									<span class="mt-0.5 block text-[10px] text-muted-foreground">
										{relativeTime(n.created_at)}
									</span>
								{/if}
							</AlertDescription>
						</Alert>
					{/each}
				</div>
			{/if}
		</div>
	</Popover.Content>
</Popover.Root>
