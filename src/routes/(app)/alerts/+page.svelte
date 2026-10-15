<script lang="ts">
	import { useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import StockLogo from '$lib/components/StockLogo.svelte';
	import { useAlertRules, useAlertRuleMutations } from '$lib/queries/alert-rules.svelte';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import NewAlertRuleDialog from '$lib/components/NewAlertRuleDialog.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import UpgradePrompt from '$lib/components/UpgradePrompt.svelte';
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
	import { limitOr } from '$lib/limit-utils';
	import { lang, locale, t } from '$lib/i18n';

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

	// Limits from /api/subscription (null = unlimited) — works for premium's
	// 5-rule cap too, not just the free 3. Suppressed while the subscription
	// query is pending/errored — the free fallback must never gate a paid
	// tier mid-load ("Plan limit reached" flash).
	const tierReady = $derived(!subscription.isPending && !subscription.isError);
	const ruleLimit = $derived(limitOr(subscription.data?.limits?.alertRules, 1));
	const atLimit = $derived(tierReady && ruleLimit !== null && allRules.length >= ruleLimit);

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

	// Toggle errors surface via the shared mutation's toast — no local catch.
	function toggle(rule: AlertRule): void {
		mutations.toggleActive(rule.id, !rule.is_active);
	}

	// Destructive delete requires explicit confirmation.
	let deleteOpen = $state(false);
	let deleteTarget = $state<AlertRule | null>(null);
	let deleting = $state(false);

	function askRemove(rule: AlertRule): void {
		deleteTarget = rule;
		deleteOpen = true;
	}

	async function confirmRemove(): Promise<void> {
		if (!deleteTarget) return;
		deleting = true;
		await mutations.remove(deleteTarget.id);
		deleting = false;
		deleteOpen = false;
		deleteTarget = null;
	}
</script>
<svelte:head>
	<title>Alerts — ValphaSignet</title>
</svelte:head>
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
			{#if ruleLimit !== null}
				<span class="text-xs font-medium text-muted-foreground tabular-nums">
					{allRules.length}/{ruleLimit} rules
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
					<CardDescription>{$t('page.alerts.activeRules')}</CardDescription>
					<CardTitle class="text-2xl tabular-nums">{activeCount}</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>{$t('page.alerts.paused')}</CardDescription>
					<CardTitle class="text-2xl tabular-nums text-muted-foreground">{pausedCount}</CardTitle>
				</CardHeader>
			</Card>
			<Card>
				<CardHeader class="pb-2">
					<CardDescription>{$t('page.alerts.totalTriggers')}</CardDescription>
					<CardTitle class="text-2xl tabular-nums">{triggeredCount}</CardTitle>
				</CardHeader>
			</Card>
		</div>

		{#if atLimit}
			<UpgradePrompt
				title="Plan limit reached"
				message={`Your plan allows up to ${ruleLimit} alert rules. Delete a rule or upgrade for more.`}
			/>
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
					{$t('page.alerts.yourRules')}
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
						<button type="button" class="underline" onclick={() => rules.refetch()}>{$t('action.retry')}</button>
					</div>
				{:else if filtered.length === 0}
					<div class="flex flex-col items-center gap-3 py-12 text-center">
						<div class="flex size-12 items-center justify-center rounded-full bg-muted">
							<Bell class="size-5 text-muted-foreground" />
						</div>
						<div>
							<p class="font-medium">
								{filter === 'paused'
									? `${$t('page.alerts.paused')} — 0`
									: filter === 'active'
										? `${$t('page.alerts.active')} — 0`
										: $t('page.alerts.empty.title')}
							</p>
							<p class="text-sm text-muted-foreground">
								{filter === 'all'
									? $t('page.alerts.empty.body')
									: $t('page.alerts.empty.filteredBody')}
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
										<a href="/stock/{rule.symbol}" class="flex items-center gap-2 hover:underline">
											<StockLogo symbol={rule.symbol} size="sm" />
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
												aria-label={rule.is_active ? $t('page.alerts.pause') : $t('page.alerts.resume')}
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
													<DropdownMenu.Item variant="destructive" onclick={() => askRemove(rule)}>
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
										<a href="/stock/{rule.symbol}" class="flex items-center gap-2 hover:underline">
											<StockLogo symbol={rule.symbol} size="xs" />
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
										onclick={() => askRemove(rule)}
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

<ConfirmDialog
	bind:open={deleteOpen}
	title="Delete alert rule?"
	description={deleteTarget
		? `${deleteTarget.symbol} ${METRIC_LABEL[deleteTarget.metric]} {OP_LABEL[deleteTarget.operator]} {fmtThreshold(deleteTarget.metric, deleteTarget.threshold)} will stop monitoring immediately.`
		: ''}
	confirmLabel="Delete"
	pending={deleting}
	onconfirm={confirmRemove}
/>
