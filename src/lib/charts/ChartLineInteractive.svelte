<script lang="ts">
	import { BarChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useBalanceEntries } from '$lib/queries/balance-entries';
	import { buildEquitySeries, type EquityPoint } from '$lib/charts/equity-series';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';

	type SeriesKey = 'deposits' | 'realizedPnl';

	interface WeekBucket {
		week: string; // formatted week-start label, e.g. "Apr 6"
		ts: number; // week-start timestamp (for ordering)
		deposits: number; // delta that week
		realizedPnl: number; // delta that week
	}

	const MAX_WEEKS = 12;

	/** Monday-of-week for any date (ISO week start). */
	function weekStart(d: Date): Date {
		const x = new Date(d);
		x.setHours(0, 0, 0, 0);
		const day = x.getDay(); // 0=Sun ... 6=Sat
		const diff = day === 0 ? -6 : 1 - day; // shift back to Monday
		x.setDate(x.getDate() + diff);
		return x;
	}

	/**
	 * Collapse the daily forward-filled equity series into one bucket per ISO
	 * week (Mon–Sun), each holding the DELTA vs the prior week's end — i.e. how
	 * much was deposited / realized *that week*. Returns the most recent
	 * MAX_WEEKS weeks, oldest first so the chart reads left→right / top→bottom.
	 */
	function bucketWeekly(points: EquityPoint[]): WeekBucket[] {
		if (points.length === 0) return [];
		// Last point per ISO week wins (forward-filled → last day = week's end).
		const byWeek = new Map<number, EquityPoint>();
		for (const p of points) {
			byWeek.set(weekStart(p.date).getTime(), p);
		}
		const ordered = [...byWeek.entries()].sort((a, b) => a[0] - b[0]);
		const out: WeekBucket[] = [];
		let prevDep = 0;
		let prevPnl = 0;
		for (const [ts, p] of ordered) {
			out.push({
				ts,
				week: new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
				deposits: p.deposits - prevDep,
				realizedPnl: p.realizedPnl - prevPnl
			});
			prevDep = p.deposits;
			prevPnl = p.realizedPnl;
		}
		return out.slice(-MAX_WEEKS);
	}

	// Two toggleable series — per-week deltas rendered as horizontal bars.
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
	const weekly = $derived(bucketWeekly(dailySeries));

	// Cumulative totals (last daily point) for the toggle cards.
	const totals = $derived({
		deposits: dailySeries.length ? dailySeries[dailySeries.length - 1].deposits : 0,
		realizedPnl: dailySeries.length ? dailySeries[dailySeries.length - 1].realizedPnl : 0
	});

	// Week-over-week delta of the ACTIVE series, for the footer trend line.
	const wow = $derived.by(() => {
		if (weekly.length < 2) return null;
		const cur = weekly[weekly.length - 1][activeChart];
		const prev = weekly[weekly.length - 2][activeChart];
		return cur - prev;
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
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>Account Growth</CardTitle>
			<CardDescription>Weekly contributions and realized P&amp;L (last {MAX_WEEKS} weeks)</CardDescription>
		</div>
		{#if hasData}
			<!-- Toggle cards: click to swap the active series. Hidden when no data
			     so we never show $0 / $0. -->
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
			<div class="flex h-[250px] flex-col items-center justify-center gap-3 px-6 text-center">
				<p class="text-sm text-muted-foreground">
					No account activity yet. Add a deposit or close a trade to see your weekly growth.
				</p>
				<Button href="/wallet" size="sm">Go to Wallet</Button>
			</div>
		{:else}
			<Chart.Container config={chartConfig} class="aspect-auto h-[250px] w-full">
				<BarChart
					data={weekly}
					y="week"
					series={[
						{
							key: activeChart,
							label: chartConfig[activeChart].label,
							color: 'var(--color-' + activeChart + ')'
						}
					]}
					orientation="horizontal"
					bandPadding={0.35}
				>
					{#snippet tooltip()}
						<Chart.Tooltip />
					{/snippet}
				</BarChart>
			</Chart.Container>

			<div class="mt-4 flex flex-wrap items-center gap-4">
				{#each KEYS as key (key)}
					<div class="flex items-center gap-2 text-xs">
						<span class="size-2.5 rounded-[2px]" style="background: var(--color-{key})"></span>
						<span class="text-muted-foreground">{chartConfig[key].label}</span>
					</div>
				{/each}
			</div>
		{/if}
	</CardContent>
	{#if hasData && weekly.length >= 2}
		<CardFooter class="flex-col items-start gap-1 border-t px-6 py-4 text-sm">
			<div class="flex items-center gap-2 leading-none font-medium {#if wow === null}{:else if wow >= 0}text-emerald-500{:else}text-red-500{/if}">
				{#if wow !== null && wow >= 0}
					<TrendingUp class="h-4 w-4" />
					Up {fmtCurrency(wow)} vs last week
				{:else if wow !== null}
					<TrendingDown class="h-4 w-4" />
					Down {fmtCurrency(Math.abs(wow))} vs last week
				{/if}
			</div>
			<div class="leading-none text-muted-foreground">
				Showing weekly {chartConfig[activeChart].label.toLowerCase()} for the last {weekly.length} weeks
			</div>
		</CardFooter>
	{/if}
</Card>
