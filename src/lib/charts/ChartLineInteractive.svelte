<script lang="ts">
	import { LineChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useBalanceEntries } from '$lib/queries/balance-entries';
	import { buildEquitySeries } from '$lib/charts/equity-series';

	type SeriesKey = 'deposits' | 'realizedPnl';

	// Two toggleable cumulative series — same data the equity-growth area
	// chart uses (daily forward-filled contributions + realized P&L).
	const chartConfig = {
		deposits: { label: 'Contributions', color: 'var(--chart-1)' },
		realizedPnl: { label: 'Realized P&L', color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig;

	const KEYS: SeriesKey[] = ['deposits', 'realizedPnl'];

	let activeChart = $state<SeriesKey>('deposits');

	const portfolio = usePortfolio();
	const entries = useBalanceEntries();

	const closedTrades = $derived(portfolio.data?.closedTrades ?? []);
	const seriesData = $derived(buildEquitySeries(entries.data ?? [], closedTrades));

	// Totals are the CURRENT cumulative value (last point of each series),
	// not a sum of daily values — these series are cumulative, so the most
	// recent point is the running total.
	const totals = $derived({
		deposits: seriesData.length ? seriesData[seriesData.length - 1].deposits : 0,
		realizedPnl: seriesData.length ? seriesData[seriesData.length - 1].realizedPnl : 0
	});

	const loading = $derived(portfolio.isPending || entries.isPending);
	const errored = $derived(!!portfolio.error || !!entries.error);

	function fmtCurrency(n: number): string {
		return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', {
			minimumFractionDigits: 0,
			maximumFractionDigits: 0
		})}`;
	}

	function fmtDate(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	}
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Account Growth</CardTitle>
			<CardDescription>Contributions and realized P&amp;L over time</CardDescription>
		</div>
		<div class="flex">
			{#each KEYS as key (key)}
				<button
					type="button"
					data-active={activeChart === key}
					class="flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
					onclick={() => (activeChart = key)}
				>
					<span class="text-xs text-muted-foreground">{chartConfig[key].label}</span>
					<span class="text-lg font-bold leading-none tabular-nums sm:text-3xl">
						{fmtCurrency(totals[key])}
					</span>
				</button>
			{/each}
		</div>
	</CardHeader>
	<CardContent class="px-2 sm:p-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[250px] w-full" />
		{:else if errored}
			<div class="flex h-[250px] items-center justify-center text-sm text-muted-foreground">
				Couldn't load account history.
			</div>
		{:else if seriesData.length < 2}
			<div
				class="flex h-[250px] items-center justify-center px-6 text-center text-sm text-muted-foreground"
			>
				Not enough account activity yet to show growth.
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[250px] w-full">
				<LineChart
					data={seriesData}
					x="date"
					series={[
						{
							key: activeChart,
							label: chartConfig[activeChart].label,
							color: 'var(--color-' + activeChart + ')'
						}
					]}
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(v) => fmtDate(v)} />
					{/snippet}
				</LineChart>
			</Chart.Container>
		{/if}
	</CardContent>
</Card>
