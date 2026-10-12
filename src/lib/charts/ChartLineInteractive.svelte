<script lang="ts">
	import { defineChart, barY } from '@tanstack/charts';
	import { Chart as TanStackChart } from '@tanstack/charts/svelte';
	import { tooltip } from '@tanstack/charts/tooltip';
	import { scaleLinear } from '@tanstack/charts/scales/linear';
	import { scaleBand } from '@tanstack/charts/scales/band';
	import * as Chart from '$lib/components/ui/chart';
	import { resolveCssVar } from '$lib/charts/theme-colors.svelte';
	import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import ShimmerPreload from '$lib/components/ShimmerPreload.svelte';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useEquityCurve, reviveEquitySeries } from '$lib/queries/equity';
	import type { EquityPoint } from '$lib/charts/equity-series';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import { lang, locale, t } from '$lib/i18n';

	type SeriesKey = 'deposits' | 'realizedPnl';

	interface DayBucket {
		date: Date; // raw date — drives the UTC time scale on X
		deposits: number; // delta that day
		realizedPnl: number; // delta that day
	}

	const MAX_DAYS = 90;

	/**
	 * Day-over-day deltas from the forward-filled equity series — how much was
	 * deposited / realized *each day*. The source series is already one point
	 * per day, so this is just the first difference. Returns the most recent
	 * MAX_DAYS days, oldest first so the time-scale X-axis renders left→right
	 * chronologically. Keeps `date` as a real Date (not a formatted string) so
	 * scaleUtc can place ticks correctly.
	 */
	function bucketDaily(points: EquityPoint[]): DayBucket[] {
		if (points.length === 0) return [];
		const out: DayBucket[] = [];
		let prevDep = 0;
		let prevPnl = 0;
		for (const p of points) {
			out.push({
				date: p.date,
				deposits: p.deposits - prevDep,
				realizedPnl: p.realizedPnl - prevPnl
			});
			prevDep = p.deposits;
			prevPnl = p.realizedPnl;
		}
		return out.slice(-MAX_DAYS);
	}

	function fmtMonth(value: unknown): string {
		const d = new Date(value as string | number | Date);
		return Number.isNaN(d.getTime())
			? String(value)
			: d.toLocaleDateString(locale($lang), { month: 'short', day: 'numeric' });
	}

	// Two toggleable series — per-week deltas rendered as horizontal bars.
	const chartConfig = {
		deposits: { label: 'Contributions', color: 'var(--chart-1)' },
		realizedPnl: { label: 'Realized P&L', color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig;

	const KEYS: SeriesKey[] = ['deposits', 'realizedPnl'];

	let activeChart = $state<SeriesKey>('deposits');

	const portfolio = usePortfolio();
	const equity = useEquityCurve();

	// Revive at the boundary (#118): a hydrated-fresh SSR cache entry (via
	// /analytics + shared QueryClient singleton) serves ISO strings — the
	// barY key accessor's `date.getTime()` throws on them.
	const dailySeries = $derived(reviveEquitySeries(equity.data?.series));
	const daily = $derived(
		bucketDaily(dailySeries).filter(
			(d) => Number.isFinite(d.deposits) && Number.isFinite(d.realizedPnl)
		)
	);

	// Cumulative totals (last daily point) for the toggle cards.
	const totals = $derived({
		deposits: dailySeries.length ? dailySeries[dailySeries.length - 1].deposits : 0,
		realizedPnl: dailySeries.length ? dailySeries[dailySeries.length - 1].realizedPnl : 0
	});

	// Day-over-day delta of the ACTIVE series, for the footer trend line.
	const dod = $derived.by(() => {
		if (daily.length < 2) return null;
		const cur = daily[daily.length - 1][activeChart];
		const prev = daily[daily.length - 2][activeChart];
		return cur - prev;
	});

	const loading = $derived(equity.isPending);
	const errored = $derived(!!equity.error);
	const hasData = $derived(daily.length >= 2);
	const activeIsFlat = $derived(
		daily.length >= 2 && daily.every((d) => d[activeChart] === daily[0][activeChart])
	);
	// Distinguish "wallet has cash but no contribution history" (e.g. user used
	// Set Balance, which updates cash_balance without writing a ledger entry)
	// from a genuinely empty wallet. The chart can only plot events that flow
	// through `buildEquitySeries` — deposits, withdrawals, and closed-trade
	// P&L — so a Set-only wallet has zero bars even when the cash card is full.
	const cash = $derived(portfolio.data?.cash ?? 0);
	const hasCashNoHistory = $derived(!hasData && cash > 0);

	function fmtCurrency(n: number): string {
		return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString(locale($lang), {
			minimumFractionDigits: 0,
			maximumFractionDigits: 0
		})}`;
	}

	// --- TanStack bar definition -------------------------------------------
	// SVG fill attributes don't resolve CSS vars; resolve the active series
	// color from the scoped Chart.Container (--color-<key>), like the
	// candlestick trial resolves its theme tokens.
	let chartHost = $state<HTMLDivElement | null>(null);
	const activeFill = $derived.by(() => {
		void chartHost;
		const fallback = activeChart === 'deposits' ? '#10b981' : '#f59e0b';
		return resolveCssVar(`--color-${activeChart}`, fallback, chartHost);
	});

	const BAR_HEIGHT = 250;

	const definition = $derived(
		defineChart({
			marks: [
				barY(daily, {
					id: activeChart,
					x: 'date',
					y: activeChart,
					key: (d: DayBucket) => d.date.getTime(),
					fill: activeFill,
					inset: 0.2
				})
			],
			x: { scale: () => scaleBand<Date>(), format: fmtMonth },
			y: { scale: scaleLinear, grid: true },
			tooltip
		})
	);
</script>

<Card class="py-4 sm:py-0">
	<CardHeader class="flex flex-col items-stretch border-b p-0! sm:flex-row">
		<div class="flex flex-1 flex-col justify-center gap-1 px-6 pb-3 sm:pb-0">
			<CardTitle>{$t('page.wallet.accountGrowth')}</CardTitle>
			<CardDescription>Daily contributions and realized P&amp;L (last {MAX_DAYS} days)</CardDescription>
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
			<ShimmerPreload label="Loading growth" hero heroClass="aspect-auto h-[250px] w-full" />
		{:else if errored}
			<div class="flex h-[250px] items-center justify-center text-sm text-muted-foreground">
				Couldn't load account history.
			</div>
		{:else if !hasData || activeIsFlat}
			<div class="flex h-[250px] flex-col items-center justify-center gap-3 px-6 text-center">
				{#if hasCashNoHistory}
					<p class="text-sm text-muted-foreground">
						You have <span class="font-medium text-foreground">{fmtCurrency(cash)}</span> cash, but no
						contribution history yet. Use <span class="font-medium">Deposit</span> (not Set Balance)
						below — deposits show up here as bars over time.
					</p>
				{:else}
					<p class="text-sm text-muted-foreground">
						No account activity yet. Add a deposit or close a trade to see your daily growth.
					</p>
				{/if}
				<Button href="/wallet" size="sm">Go to Wallet</Button>
			</div>
		{:else}
			<div use:motionReveal bind:this={chartHost}>
				<Chart.Container config={chartConfig} class="aspect-auto h-[250px] w-full">
					<TanStackChart {definition} height={BAR_HEIGHT} ariaLabel="Daily account growth" />
				</Chart.Container>
			</div>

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
	{#if hasData && daily.length >= 2}
		<CardFooter class="flex-col items-start gap-1 border-t px-6 py-4 text-sm">
			<div class="flex items-center gap-2 leading-none font-medium {dod === null ? '' : dod >= 0 ? 'text-emerald-500' : 'text-red-500'}">
				{#if dod !== null && dod >= 0}
					<TrendingUp class="h-4 w-4" />
					Up {fmtCurrency(dod)} vs yesterday
				{:else if dod !== null}
					<TrendingDown class="h-4 w-4" />
					Down {fmtCurrency(Math.abs(dod))} vs yesterday
				{/if}
			</div>
			<div class="leading-none text-muted-foreground">
				Showing daily {chartConfig[activeChart].label.toLowerCase()} for the last {daily.length} days
			</div>
		</CardFooter>
	{/if}
</Card>
