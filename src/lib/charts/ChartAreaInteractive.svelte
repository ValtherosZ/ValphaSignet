<script lang="ts">
	import { AreaChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import * as Select from '$lib/components/ui/select';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useBalanceEntries } from '$lib/queries/balance-entries';
	import { buildEquitySeries } from '$lib/charts/equity-series';

	type RangeKey = '90d' | '30d' | '7d';

	const RANGES: { value: RangeKey; days: number; label: string }[] = [
		{ value: '90d', days: 90, label: 'Last 3 months' },
		{ value: '30d', days: 30, label: 'Last 30 days' },
		{ value: '7d', days: 7, label: 'Last 7 days' },
	];

	let timeRange = $state<RangeKey>('90d');

	const portfolio = usePortfolio();
	const entries = useBalanceEntries();

	const closedTrades = $derived(portfolio.data?.closedTrades ?? []);

	const chartConfig = {
		deposits: { label: 'Deposits', color: 'var(--chart-1)' },
		realizedPnl: { label: 'Realized P&L', color: 'var(--chart-2)' },
	} satisfies Chart.ChartConfig;

	const fullSeries = $derived(buildEquitySeries(entries.data ?? [], closedTrades));

	const seriesData = $derived.by(() => {
		const days = RANGES.find((r) => r.value === timeRange)?.days ?? 90;
		const cutoff = Date.now() - days * 86_400_000;
		return fullSeries.filter((p) => p.date.getTime() >= cutoff);
	});

	const rangeLabel = $derived(RANGES.find((r) => r.value === timeRange)?.label ?? '');

	const loading = $derived(portfolio.isPending || entries.isPending);
	const errored = $derived(!!portfolio.error || !!entries.error);

	function fmtDate(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	}
</script>

<Card class="pt-0">
	<CardHeader class="flex items-center gap-2 space-y-0 border-b py-5 sm:flex-row">
		<div class="grid flex-1 gap-1">
			<CardTitle>Equity Growth</CardTitle>
			<CardDescription>Cumulative contributions + realized P&amp;L ({rangeLabel})</CardDescription>
		</div>
		<Select.Root type="single" bind:value={timeRange}>
			<Select.Trigger class="hidden w-[160px] rounded-lg sm:ml-auto sm:flex">
				{rangeLabel}
			</Select.Trigger>
			<Select.Content class="rounded-xl">
				{#each RANGES as r (r.value)}
					<Select.Item value={r.value} label={r.label} class="rounded-lg">{r.label}</Select.Item>
				{/each}
			</Select.Content>
		</Select.Root>
	</CardHeader>
	<CardContent class="px-2 pt-4 sm:px-6 sm:pt-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[250px] w-full" />
		{:else if errored}
			<div class="flex h-[250px] items-center justify-center text-sm text-muted-foreground">
				Couldn't load account history.
			</div>
		{:else if seriesData.length < 2}
			<div class="flex h-[250px] items-center justify-center text-center text-sm text-muted-foreground">
				Not enough account activity yet to show equity growth.
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[250px] w-full">
				<AreaChart
					data={seriesData}
					x="date"
					series={[
						{ key: 'deposits', label: 'Deposits', color: 'var(--color-deposits)' },
						{ key: 'realizedPnl', label: 'Realized P&L', color: 'var(--color-realizedPnl)' },
					]}
					seriesLayout="stack"
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(v) => fmtDate(v)} />
					{/snippet}
				</AreaChart>
			</Chart.Container>

			<div class="mt-4 flex flex-wrap items-center gap-4">
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-1)"></span>
					<span class="text-muted-foreground">Deposits</span>
				</div>
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 rounded-[2px]" style="background: var(--chart-2)"></span>
					<span class="text-muted-foreground">Realized P&amp;L</span>
				</div>
			</div>
		{/if}
	</CardContent>
</Card>
