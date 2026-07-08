<script lang="ts">
	import { createQuery, useQueryClient } from '@tanstack/svelte-query';
	import { goto } from '$app/navigation';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Alert, AlertTitle, AlertDescription } from '$lib/components/ui/alert';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import type { Notification } from '$lib/db/types';
	import { toast } from 'svelte-sonner';
	import Info from '@lucide/svelte/icons/info';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import CheckCheck from '@lucide/svelte/icons/check-check';

	const auth = useAuth();
	const qc = useQueryClient();

	let view = $state<'unread' | 'all'>('unread');

	const query = createQuery<Notification[]>(() => ({
		queryKey: ['notifications', view],
		queryFn: async () => {
			if (!auth.isSignedIn) return [];
			const res = await fetch(`/api/notifications?${view === 'unread' ? 'unread=true' : ''}`);
			if (!res.ok) return [];
			return (await res.json()) as Notification[];
		},
		enabled: auth.isSignedIn,
		refetchInterval: 30_000,
		staleTime: 30_000,
		retry: 1
	}));

	const items = $derived(query.data ?? []);
	const unreadCount = $derived(items.filter((n) => !n.is_read).length);

	async function markAllRead() {
		try {
			await fetch('/api/notifications', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ markAllRead: true })
			});
			await qc.invalidateQueries({ queryKey: ['notifications'] });
		} catch {}
	}

	async function sendTestNotification() {
		try {
			const isGain = Math.random() > 0.3;
			const pct = isGain ? (3 + Math.random() * 5).toFixed(1) : -(2 + Math.random() * 4).toFixed(1);
			await fetch('/api/notifications', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					type: 'big_move',
					symbol: ['AAPL', 'TSLA', 'NVDA', 'MSFT', 'AMZN'][Math.floor(Math.random() * 5)],
					title: `Test: ${isGain ? 'Surge' : 'Drop'} detected`,
					message: `${isGain ? '+' : ''}${pct}% move in the last hour`,
					severity: isGain ? 'info' : 'critical',
					action_url: '/analytics'
				})
			});
			await qc.invalidateQueries({ queryKey: ['notifications'] });
			toast.success('Test notification sent!');
		} catch {
			toast.error('Failed to send test notification');
		}
	}

	async function clickNotification(n: Notification) {
		// Mark read if unread
		if (!n.is_read) {
			try {
				await fetch('/api/notifications', {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ id: n.id })
				});
				await qc.invalidateQueries({ queryKey: ['notifications'] });
			} catch {}
		}
		// Navigate to the action URL if available
		if (n.action_url) goto(n.action_url);
	}

	type SeverityLook = { icon: typeof Info; variant: 'default' | 'destructive'; cls: string };
	function lookFor(n: Notification): SeverityLook {
		if (n.type === 'daily_digest') return { icon: Sparkles, variant: 'default', cls: 'text-chart-2' };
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

	function fmtVal(n: number | null): string {
		return n == null ? '' : Number.isInteger(n) ? String(n) : n.toFixed(2);
	}
</script>

<div class="space-y-6">
	<div class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-semibold">Notifications</h1>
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
			<Button variant="outline" size="sm" onclick={sendTestNotification}>
				<Sparkles class="h-3.5 w-3.5" />
				<span class="hidden sm:inline">Test</span>
			</Button>
			{#if unreadCount > 0}
				<Button variant="outline" size="sm" onclick={markAllRead}>
					<CheckCheck class="h-3.5 w-3.5" />
					Mark all read
				</Button>
			{/if}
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
					{view === 'unread' ? "You're all caught up" : 'No notifications yet'}
				</p>
			</CardContent>
		</Card>
	{:else}
		<div class="flex flex-col gap-3">
			{#each items as n (n.id)}
				{@const look = lookFor(n)}
				{@const Icon = look.icon}
				<button
					type="button"
					onclick={() => clickNotification(n)}
					class="text-left transition-opacity {!n.is_read ? '' : 'opacity-60'}"
				>
					<Alert variant={look.variant} class="gap-1.5 {!n.is_read ? 'border-l-4 border-l-chart-2' : ''}">
						<Icon class={look.cls} />
						<AlertTitle class="text-sm font-medium">
							{n.symbol}{n.symbol && n.title ? ' · ' : ''}{n.title}
							{#if !n.is_read}
								<span class="ml-1.5 inline-block size-1.5 rounded-full bg-chart-2 align-middle"></span>
							{/if}
						</AlertTitle>
						<AlertDescription class="text-xs">
							{n.message}
							<div class="mt-1 flex items-center gap-3 text-[10px] text-muted-foreground">
								{#if n.current_value !== null && n.threshold_value !== null}
									<span class="tabular-nums">{fmtVal(n.current_value)} vs {fmtVal(n.threshold_value)}</span>
								{/if}
								{#if n.created_at}
									<span>{relativeTime(n.created_at)}</span>
								{/if}
								{#if n.action_url}
									<span class="text-chart-2">View →</span>
								{/if}
							</div>
						</AlertDescription>
					</Alert>
				</button>
			{/each}
		</div>
	{/if}
</div>
