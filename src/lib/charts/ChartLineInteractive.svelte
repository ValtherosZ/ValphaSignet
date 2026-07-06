<script lang="ts">
	import { BarChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useBalanceEntries } from '$lib/queries/balance-entries';
	import { buildEquitySeries, type EquityPoint } from '$lib/charts/equity-series';

	type SeriesKey = 'deposits' | 'realizedPnl';

	interface MonthBucket {
		month: Date;
		deposits: number;
		realizedPnl: number;
	}

	/**
	 * Collapse the daily forward-filled equity series into one bucket per
	 * calendar month, each holding the DELTA vs the prior month-end — i.e. how
	 * much was deposited / realized *that month*. Bars read best as per-period
	 * changes (the shadcn "visitors per month" semantics) rather than a rising
	 * cumulative staircase.
	 */
	function bucketMonthly(points: EquityPoint[]): MonthBucket[] {
		if (points.length === 0) return [];
		// Last point per year-month wins (series is forward-filled, so the last
		// day of a month = that month's ending cumulative value).
		const byMonth = new Map<string, EquityPoint>();
		for (const p of points) {
			byMonth.set(`${p.date.getFullYear()}-${p.date.getMonth()}`, p);
		}
		const ordered = [...byMonth.values()].sort(
			(a, b) => a.date.getTime() - b.date.getTime()
		);
		const out: MonthBucket[] = [];
		let prevDep = 0;
		let prevPnl = 0;
		for (const p of ordered) {
			out.push({
				month: new Date(p.date.getFullYear(), p.date.getMonth(), 1),
				deposits: p.deposits - prevDep,
				realizedPnl: p.realizedPnl - prevPnl
			});
			prevDep = p.deposits;
			prevPnl = p.realizedPnl;
		}
		return out;
	}

	// Two toggleable series — same data the analytics equity chart uses, but
	// bucketed into monthly deltas and rendered as bars.
	const chartConfig = {
		deposits: { label: 'Contributions', color: 'var(--chart-1)' },
		realizedPnl: { label: 'Realized P&L', color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig;

	const KEYS: SeriesKey[] = ['deposits', 'realizedPnl'];

	let activeChart = $state<SeriesKey>('deposits');

	const portfolio = usePortfolio();
	const entries = useBalanceEntries();

	const closedTrades = $derived(portfolio.data?.closedTrades ?? []);
	const dailySeries = $derived(buildEquitySeries(entries.data ?? [], closedTrades));
	const monthly = $derived(bucketMonthly(dailySeries));

	// Cumulative totals (last daily point) for the toggle cards — the running
	// total, not a sum of the monthly deltas.
	const totals = $derived({
		deposits: dailySeries.length ? dailySeries[dailySeries.length - 1].deposits : 0,
		realizedPnl: dailySeries.length ? dailySeries[dailySeries.length - 1].realizedPnl : 0
	});

	const loading = $derived(portfolio.isPending || entries.isPending);
	const errored = $derived(!!portfolio.error || !!entries.error);
	const hasData = $derived(dailySeries.length >= 2);

	function fmtCurrency(n: number): string {
		return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', {
			minimumFractionDigits: 0,
			maximumFractionDigits: 0
		})}`;
	}

	function fmtMonth(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
	}
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Account Growth</CardTitle>
			<CardDescription>Monthly contributions and realized P&amp;L</CardDescription>
		</div>
		{#if hasData}
			<!-- Toggle cards: click to swap the active series in the bar chart.
			     Hidden entirely when there's no data so we never show $0 / $0. -->
			<div class="flex">
				{#each KEYS as key (key)}
					<button
						type="button"
						data-active={activeChart === key}
						class="flex flex-1 flex-col justify-center gap-1 border-t px-6 py-4 text-left even:border-l data-[active=true]:bg-muted/50 sm:border-t-0 sm:border-l sm:px-8 sm:py-6"
						onclick={() => (activeChart = key)}
					>
						<span class="text-xs text-muted-foreground">{chartConfig[key].label}</span>
						<span
							class="text-lg font-bold leading-none tabular-nums sm:text-3xl {key === 'realizedPnl' && totals[key] < 0
								? 'text-red-500'
								: ''}"
						>
							{fmtCurrency(totals[key])}
						</span>
					</button>
				{/each}
			</div>
		{/if}
	</CardHeader>
	<CardContent class="px-2 sm:p-6">
		{#if loading}
			<Skeleton class="aspect-auto h-[250px] w-full" />
		{:else if errored}
			<div class="flex h-[250px] items-center justify-center text-sm text-muted-foreground">
				Couldn't load account history.
			</div>
		{:else if !hasData}
			<!-- Cleaner empty state: no $0 cards, just a friendly onboarding CTA. -->
			<div class="flex h-[250px] flex-col items-center justify-center gap-3 px-6 text-center">
				<p class="text-sm text-muted-foreground">
					No account activity yet. Add a deposit or close a trade to see your monthly growth.
				</p>
				<Button href="/wallet" size="sm">Go to Wallet</Button>
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[250px] w-full">
				<BarChart
					data={monthly}
					x="month"
					series={[
						{
							key: activeChart,
							label: chartConfig[activeChart].label,
							color: 'var(--color-' + activeChart + ')'
						}
					]}
					bandPadding={0.4}
				>
					{#snippet tooltip()}
						<Chart.Tooltip labelFormatter={(v) => fmtMonth(v)} />
					{/snippet}
				</BarChart>
			</Chart.Container>

			<div class="mt-4 flex flex-wrap items-center gap-4">
				{#each KEYS as key (key)}
					<div class="flex items-center gap-2 text-xs">
						<span
							class="size-2.5 rounded-[2px]"
							style="background: var(--color-{key})"
						></span>
						<span class="text-muted-foreground">{chartConfig[key].label}</span>
					</div>
				{/each}
			</div>
		{/if}
	</CardContent>
</Card>
