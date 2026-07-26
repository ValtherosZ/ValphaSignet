<script lang="ts">
	import { useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useAlertRules, useAlertRuleMutations } from '$lib/queries/alert-rules.svelte';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import NewAlertRuleDialog from '$lib/components/NewAlertRuleDialog.svelte';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import type { AlertMetric, AlertOperator, AlertRule } from '$lib/db/types';
	import Bell from '@lucide/svelte/icons/bell';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import MoreVertical from '@lucide/svelte/icons/more-vertical';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import { lang, locale, t } from '$lib/i18n';

	const FREE_LIMIT = 3;
	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));
	const auth = useAuth();
	const rules = useAlertRules();
	const mutations = useAlertRuleMutations();
	const subscription = useSubscription();

	type FilterKey = 'all' | 'active' | 'paused';
	let filter = $state<FilterKey>('active');

	const allRules = $derived(rules.data ?? []);
	const filtered = $derived.by(() => {
		if (filter === 'active') return allRules.filter((r) => r.is_active);
		if (filter === 'paused') return allRules.filter((r) => !r.is_active);
		return allRules;
	});
	const activeCount = $derived(allRules.filter((r) => r.is_active).length);
	const pausedCount = $derived(allRules.length - activeCount);
	const triggeredCount = $derived(allRules.reduce((s, r) => s + (r.trigger_count ?? 0), 0));

	const isFree = $derived(subscription.data?.status === 'free');
	const atLimit = $derived(isFree && allRules.length >= FREE_LIMIT);

	const METRIC_LABEL: Record<AlertMetric, string> = {
		price: 'Price',
		change_percent: 'Day %',
		rsi: 'RSI',
		pe_ratio: 'P/E',
		volume: 'Volume',
		market_cap: 'Mkt Cap',
		dividend_yield: 'Div %',
		macd_signal: 'MACD'
	};

	const OP_LABEL: Record<AlertOperator, string> = {
		gt: '>',
		lt: '<',
		gte: '≥',
		lte: '≤',
		eq: '=',
		crosses_above: '↑cross',
		crosses_below: '↓cross'
	};

	const OP_ICON: Partial<Record<AlertOperator, typeof ArrowUp>> = {
		gt: ArrowUp,
		gte: ArrowUp,
		crosses_above: ArrowUp,
		lt: ArrowDown,
		lte: ArrowDown,
		crosses_below: ArrowDown
	};

	function fmtThreshold(m: AlertMetric, v: number): string {
		if (m === 'price' || m === 'market_cap') {
			const abs = Math.abs(v);
			if ((m === 'market_cap' || abs >= 1_000_000) && abs >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
			if (abs >= 1e6) return `${(v / 1e6).toFixed(2)}M`;
			return v.toLocaleString(locale($lang), { minimumFractionDigits: 0, maximumFractionDigits: 2 });
		}
		if (m === 'volume') return v.toLocaleString(locale($lang));
		return v.toLocaleString(locale($lang), { maximumFractionDigits: 4 });
	}

	function fmtRelative(iso: string | null): string {
		if (!iso) return 'never';
		const d = new Date(iso);
		const diff = Date.now() - d.getTime();
		const mins = Math.floor(diff / 60_000);
		if (mins < 1) return 'just now';
		if (mins < 60) return `${mins}m ago`;
		const hrs = Math.floor(mins / 60);
		if (hrs < 24) return `${hrs}h ago`;
		const days = Math.floor(hrs / 24);
		if (days < 30) return `${days}d ago`;
		return d.toLocaleDateString(locale($lang), { month: 'short', day: 'numeric' });
	}

	async function toggle(rule: AlertRule): Promise<void> {
		try {
			await mutations.toggleActive(rule.id, !rule.is_active);
		} catch {
			// optimistic rollback happens in the mutation wrapper
		}
	}

	async function remove(rule: AlertRule): Promise<void> {
		await mutations.remove(rule.id);
	}
</script>

<div class="space-y-6">
	<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
		<div>
			<h1 class="text-2xl font-semibold">Alerts</h1>
			<p class="text-sm text-muted-foreground">
				{$t('page.alerts.subtitle')}
			</p>
		</div>
		{#if auth.isSignedIn}
			<div class="flex items-center gap-3">
				{#if isFree}
					<span class="text-xs font-medium text-muted-foreground tabular-nums">
						{allRules.length}/{FREE_LIMIT} rules
					</span>
				{/if}
				<NewAlertRuleDialog disabled={atLimit} />
			</div>
		{/if}
	</div>

	{#if !auth.isLoaded}
		<Skeleton class="h-24 w-full" />
	{:else if !auth.isSignedIn}
		<Card>
			<CardHeader>
				<CardTitle>Sign in</CardTitle>
				<CardDescription>Sign in to create and manage alert rules.</CardDescription>
			</CardHeader>
		</Card>
	{:else}
		<!-- Summary cards -->
		<div class="grid gap-4 sm:grid-cols-3" use:motionReveal>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Active rules</CardDescription>
					<CardTitle class="text-2xl tabular-nums">{activeCount}</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Paused</CardDescription>
					<CardTitle class="text-2xl tabular-nums text-muted-foreground">{pausedCount}</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>Total triggers</CardDescription>
					<CardTitle class="text-2xl tabular-nums">{triggeredCount}</CardTitle>
				</CardHeader>
			</Card>
		</div>

		{#if atLimit}
			<Card class="border-primary/30 bg-primary/5">
				<CardContent class="flex items-center gap-3 py-4">
					<div class="flex size-9 items-center justify-center rounded-lg bg-primary/10">
						<Sparkles class="size-5 text-primary" />
					</div>
					<div class="flex-1">
						<p class="text-sm font-medium">Free plan limit reached</p>
						<p class="text-xs text-muted-foreground">Delete a rule or upgrade to Premium for unlimited alerts.</p>
					</div>
					<Button size="sm" onclick={() => window.location.href = '/settings'}>
						Upgrade
					</Button>
				</CardContent>
			</Card>
		{/if}

		<!-- Filter toggle -->
		<div class="flex flex-wrap items-center gap-1">
			{#each [['active', `Active (${activeCount})`], ['all', `All (${allRules.length})`], ['paused', `Paused (${pausedCount})`]] as [val, label] (val)}
				<button
					type="button"
					class="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors
						{filter === val
						? 'border-foreground/20 bg-foreground text-background'
						: 'border-input bg-background hover:bg-accent'}"
					onclick={() => (filter = val as FilterKey)}
				>
					{label}
				</button>
			{/each}
		</div>

		<Card>
			<CardHeader class="pb-3">
				<CardTitle class="flex items-center gap-2">
					{#if activeCount > 0}
						<BellRing class="size-4" />
					{:else}
						<Bell class="size-4" />
					{/if}
					Your rules
				</CardTitle>
				<CardDescription>
					{allRules.length} rule{allRules.length === 1 ? '' : 's'} total
				</CardDescription>
			</CardHeader>
			<CardContent>
				{#if rules.isPending}
					<Skeleton class="h-48 w-full" />
				{:else if rules.isError}
					<div class="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
						<p>Couldn't load your rules. {rules.error?.message ?? ''}</p>
						<button type="button" class="underline" onclick={() => rules.refetch()}>Retry</button>
					</div>
				{:else if filtered.length === 0}
					<div class="flex flex-col items-center gap-3 py-12 text-center">
						<div class="flex size-12 items-center justify-center rounded-full bg-muted">
							<Bell class="size-5 text-muted-foreground" />
						</div>
						<div>
							<p class="font-medium">
								{filter === 'paused'
									? 'No paused rules'
									: filter === 'active'
										? 'No active rules'
										: 'No rules yet'}
							</p>
							<p class="text-sm text-muted-foreground">
								{filter === 'paused'
									? 'Paused rules will show up here.'
									: 'Create one to get notified on price moves, RSI, and more.'}
							</p>
						</div>
					</div>
				{:else}
					<!-- Desktop table -->
					<div class="hidden overflow-x-auto md:block">
						<table class="w-full text-sm">
							<thead>
								<tr class="border-b text-left text-xs uppercase tracking-wide text-muted-foreground">
									<th class="px-2 py-2">Symbol</th>
									<th class="px-2 py-2">Condition</th>
									<th class="px-2 py-2 text-right">Threshold</th>
									<th class="px-2 py-2">Channels</th>
									<th class="px-2 py-2">Last fired</th>
									<th class="px-2 py-2 text-right">Triggers</th>
									<th class="px-2 py-2 text-center">Status</th>
									<th class="w-10 px-2 py-2"></th>
								</tr>
							</thead>
							<tbody>
								{#each filtered as rule (rule.id)}
									{@const OpIcon = OP_ICON[rule.operator]}
									<tr class="border-b last:border-0 hover:bg-accent/40">
										<td class="px-2 py-3 align-middle">
											<a href="/stock/{rule.symbol}" class="block hover:underline">
												<span class="font-semibold">{rule.symbol}</span>
											</a>
										</td>
										<td class="px-2 py-3 align-middle">
											<div class="flex items-center gap-1.5">
												{#if OpIcon}
													<OpIcon class="size-3 {(rule.operator.startsWith('gt') || rule.operator === 'crosses_above') ? 'text-emerald-500' : 'text-red-500'}" />
												{/if}
												<span class="text-muted-foreground">{METRIC_LABEL[rule.metric]}</span>
												<span class="font-mono text-xs text-muted-foreground">{OP_LABEL[rule.operator]}</span>
											</div>
										</td>
										<td class="px-2 py-3 text-right align-middle tabular-nums font-medium">
											{fmtThreshold(rule.metric, rule.threshold)}
										</td>
										<td class="px-2 py-3 align-middle">
											<div class="flex flex-wrap gap-1">
												{#each rule.channels as c (c)}
													<Badge variant="outline" class="text-[10px]">{c === 'in_app' ? 'app' : c}</Badge>
												{/each}
											</div>
										</td>
										<td class="px-2 py-3 align-middle text-xs text-muted-foreground">
											{fmtRelative(rule.last_triggered_at)}
										</td>
										<td class="px-2 py-3 text-right align-middle tabular-nums text-muted-foreground">
											{rule.trigger_count ?? 0}
										</td>
										<td class="px-2 py-3 text-center align-middle">
											<button
												type="button"
												onclick={() => toggle(rule)}
												class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium transition-colors
													{rule.is_active
													? 'bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25'
													: 'bg-muted text-muted-foreground hover:bg-muted/70'}"
												aria-label={rule.is_active ? 'Pause rule' : 'Resume rule'}
											>
												{#if rule.is_active}
													<BellRing class="size-3" /> Active
												{:else}
													<Pause class="size-3" /> Paused
												{/if}
											</button>
										</td>
										<td class="px-2 py-3 align-middle">
											<DropdownMenu.Root>
												<DropdownMenu.Trigger
													class="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
													aria-label="Rule actions"
												>
													<MoreVertical class="h-4 w-4" />
												</DropdownMenu.Trigger>
												<DropdownMenu.Content align="end">
													<DropdownMenu.Item onclick={() => toggle(rule)}>
														{#if rule.is_active}
															<Pause class="mr-2 size-4" /> Pause
														{:else}
															<Play class="mr-2 size-4" /> Resume
														{/if}
													</DropdownMenu.Item>
													<DropdownMenu.Item variant="destructive" onclick={() => remove(rule)}>
														<Trash2 class="mr-2 size-4" /> Delete
													</DropdownMenu.Item>
												</DropdownMenu.Content>
											</DropdownMenu.Root>
										</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>

					<!-- Mobile cards -->
					<div class="space-y-3 md:hidden">
						{#each filtered as rule (rule.id)}
							{@const OpIcon = OP_ICON[rule.operator]}
							<div class="rounded-lg border p-3">
								<div class="flex items-start justify-between gap-2">
									<div>
										<a href="/stock/{rule.symbol}" class="block hover:underline">
											<span class="font-semibold">{rule.symbol}</span>
										</a>
										<div class="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
											{#if OpIcon}
												<OpIcon class="size-3 {(rule.operator.startsWith('gt') || rule.operator === 'crosses_above') ? 'text-emerald-500' : 'text-red-500'}" />
											{/if}
											{METRIC_LABEL[rule.metric]} {OP_LABEL[rule.operator]}
											<span class="font-medium text-foreground tabular-nums">{fmtThreshold(rule.metric, rule.threshold)}</span>
										</div>
									</div>
									<button
										type="button"
										onclick={() => toggle(rule)}
										class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium
											{rule.is_active
											? 'bg-emerald-500/15 text-emerald-600'
											: 'bg-muted text-muted-foreground'}"
									>
										{#if rule.is_active}<BellRing class="size-3" />{:else}<Pause class="size-3" />{/if}
										{rule.is_active ? 'Active' : 'Paused'}
									</button>
								</div>
								<div class="mt-2 flex items-center justify-between text-xs text-muted-foreground">
									<div class="flex gap-1">
										{#each rule.channels as c (c)}
											<Badge variant="outline" class="text-[10px]">{c === 'in_app' ? 'app' : c}</Badge>
										{/each}
									</div>
									<span>Last fired {fmtRelative(rule.last_triggered_at)} · {rule.trigger_count ?? 0}×</span>
								</div>
								<div class="mt-2 flex justify-end">
									<button
										type="button"
										class="text-muted-foreground hover:text-red-500"
										onclick={() => remove(rule)}
										aria-label="Delete rule"
									>
										<Trash2 class="size-4" />
									</button>
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</CardContent>
		</Card>
	{/if}
</div>
