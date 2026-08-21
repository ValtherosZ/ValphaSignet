<script lang="ts">
	import { useQueryClient, useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Alert, AlertTitle, AlertDescription } from '$lib/components/ui/alert';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useUnreadNotifications, useAllNotifications } from '$lib/queries/notifications.svelte';
	import { queryKeys } from '$lib/queries/keys';
	import type { Notification } from '$lib/db/types';
	import Info from '@lucide/svelte/icons/info';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import { t } from '$lib/i18n';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import CheckCheck from '@lucide/svelte/icons/check-check';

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

	async function markAllRead() {
		const key = view === 'unread' ? queryKeys.notifications.unread() : queryKeys.notifications.allItems();
		const prev = qc.getQueryData<Notification[]>(key);
		if (prev) qc.setQueryData(key, prev.map((n) => ({ ...n, is_read: true })));
		try {
			await fetch('/api/notifications', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ markAllRead: true })
			});
		} catch {
			if (prev) qc.setQueryData(key, prev);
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
				await fetch('/api/notifications', {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ id: n.id })
				});
			} catch {
				if (prev) qc.setQueryData(key, prev);
			} finally {
				qc.invalidateQueries({ queryKey: queryKeys.notifications.all });
			}
		}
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
		{#if unreadCount > 0}
				<Button variant="outline" size="sm" onclick={markAllRead}>
					<CheckCheck class="h-3.5 w-3.5" />
					{$t('page.notifications.markAllRead')}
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
					{view === 'unread' ? $t('page.notifications.empty') : $t('page.notifications.empty')}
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
					class="block w-full cursor-pointer text-left transition-opacity hover:opacity-80 {!n.is_read ? '' : 'opacity-60'}"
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
