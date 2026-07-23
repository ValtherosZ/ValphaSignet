<script lang="ts">
	import { AreaChart, BarChart, LineChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';

	const areaConfig = {
		v: { label: 'Equity', color: 'var(--chart-1)' }
	} satisfies Chart.ChartConfig;

	const barConfig = {
		pnl: { label: 'P&L', color: 'var(--chart-1)' }
	} satisfies Chart.ChartConfig;

	const lineConfig = {
		portfolio: { label: 'Portfolio', color: 'var(--chart-1)' },
		benchmark: { label: 'SPY', color: 'var(--chart-2)' }
	} satisfies Chart.ChartConfig;

	function genEquity(): { t: number; v: number }[] {
		const pts: { t: number; v: number }[] = [];
		let v = 100;
		for (let i = 0; i < 20; i++) {
			v += (Math.random() - 0.3) * 8;
			pts.push({ t: i, v: Math.max(70, v) });
		}
		return pts;
	}

	function genPnl(): { d: number; pnl: number }[] {
		return Array.from({ length: 14 }, (_, i) => ({
			d: i,
			pnl: Math.round((Math.random() - 0.38) * 120)
		}));
	}

	function genBenchmark(): { t: number; portfolio: number; benchmark: number }[] {
		const pts: { t: number; portfolio: number; benchmark: number }[] = [];
		let p = 100;
		let b = 100;
		for (let i = 0; i < 20; i++) {
			p += (Math.random() - 0.28) * 7;
			b += (Math.random() - 0.38) * 4;
			pts.push({ t: i, portfolio: p, benchmark: b });
		}
		return pts;
	}

	const equityData = genEquity();
	const pnlData = genPnl();
	const benchmarkData = genBenchmark();

	const chartClass =
		'aspect-auto h-40 w-full overflow-hidden [&_.lc-axis-tick-label]:hidden [&_.lc-axis]:opacity-0 [&_.lc-grid]:opacity-0 [&_.lc-root-container]:!h-40';
</script>

<section id="showcase" class="px-6 py-32">
	<div class="mx-auto max-w-6xl">
		<div use:motionReveal class="mx-auto mb-16 max-w-2xl text-center">
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent-3)]">
				One workspace
			</span>
			<h2 class="mt-3 font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl">
				A surface for every decision
			</h2>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				Jump straight from the landing page into the tools you use daily.
			</p>
		</div>

		<div class="grid gap-6 md:grid-cols-2">
			<!-- Dashboard: AreaChart -->
			<a
				use:motionReveal
				href="/dashboard"
				class="glass-card group relative overflow-hidden rounded-2xl"
			>
				<div class="dashboard-theme h-40 w-full overflow-hidden bg-background">
					<Chart.Container config={areaConfig} class={chartClass}>
						<AreaChart
							data={equityData}
							x="t"
							series={[{ key: 'v', color: 'var(--color-v)' }]}
						/>
					</Chart.Container>
				</div>
				<div class="p-7">
					<span
						class="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ls-text-muted)]"
					>
						Command center
					</span>
					<div class="mt-2 flex items-center justify-between">
						<h3 class="min-w-0 pr-2 font-display text-2xl font-bold text-[var(--ls-text)]"
							>Portfolio Dashboard</h3
						>
						<ArrowUpRight
							size={20}
							class="shrink-0 text-[var(--ls-text-secondary)] transition-all duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-[var(--ls-text)]"
						/>
					</div>
					<p class="mt-2 text-sm text-[var(--ls-text-secondary)]"
						>Your full net worth, allocation, and top movers in one glance.</p
					>
				</div>
			</a>

			<!-- Trade History: BarChart -->
			<a
				use:motionReveal={{ delay: 100 }}
				href="/trade-history"
				class="glass-card group relative overflow-hidden rounded-2xl"
			>
				<div class="dashboard-theme h-40 w-full overflow-hidden bg-background">
					<Chart.Container config={barConfig} class={chartClass}>
						<BarChart
							data={pnlData}
							x="d"
							series={[{ key: 'pnl', color: 'var(--color-pnl)' }]}
							bandPadding={0.3}
						/>
					</Chart.Container>
				</div>
				<div class="p-7">
					<span
						class="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ls-text-muted)]"
					>
						Audit trail
					</span>
					<div class="mt-2 flex items-center justify-between">
						<h3 class="min-w-0 pr-2 font-display text-2xl font-bold text-[var(--ls-text)]">Trade History</h3>
						<ArrowUpRight
							size={20}
							class="shrink-0 text-[var(--ls-text-secondary)] transition-all duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-[var(--ls-text)]"
						/>
					</div>
					<p class="mt-2 text-sm text-[var(--ls-text-secondary)]"
						>Every fill, timestamped and filterable, with running P&L.</p
					>
				</div>
			</a>

			<!-- Analytics: LineChart -->
			<a
				use:motionReveal={{ delay: 200 }}
				href="/analytics"
				class="glass-card group relative overflow-hidden rounded-2xl"
			>
				<div class="dashboard-theme h-40 w-full overflow-hidden bg-background">
					<Chart.Container config={lineConfig} class={chartClass}>
						<LineChart
							data={benchmarkData}
							x="t"
							series={[
								{ key: 'portfolio', color: 'var(--color-portfolio)' },
								{ key: 'benchmark', color: 'var(--color-benchmark)' }
							]}
						/>
					</Chart.Container>
				</div>
				<div class="p-7">
					<span
						class="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ls-text-muted)]"
					>
						Insights
					</span>
					<div class="mt-2 flex items-center justify-between">
						<h3 class="min-w-0 pr-2 font-display text-2xl font-bold text-[var(--ls-text)]"
							>Performance Analytics</h3
						>
						<ArrowUpRight
							size={20}
							class="shrink-0 text-[var(--ls-text-secondary)] transition-all duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-[var(--ls-text)]"
						/>
					</div>
					<p class="mt-2 text-sm text-[var(--ls-text-secondary)]"
						>Sharpe, drawdown, win rate, and benchmark-relative returns.</p
					>
				</div>
			</a>

			<!-- News: Mock feed -->
			<a
				use:motionReveal={{ delay: 300 }}
				href="/news"
				class="glass-card group relative overflow-hidden rounded-2xl"
			>
				<div
					class="dashboard-theme h-40 w-full overflow-hidden bg-gradient-to-br from-primary/10 to-accent/10 p-4"
				>
					<div class="space-y-2.5">
						<div class="flex items-center gap-2">
							<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>
							<span class="text-[10px] font-medium text-muted-foreground">2 min ago</span>
						</div>
						<p class="text-xs font-semibold text-foreground">
							NVDA beats Q2 earnings estimates by 12%
						</p>
						<div class="flex items-center gap-2">
							<span class="h-1.5 w-1.5 rounded-full bg-muted-foreground/40"></span>
							<span class="text-[10px] font-medium text-muted-foreground">1 hr ago</span>
						</div>
						<p class="text-xs text-muted-foreground">
							Fed signals rate pause; tech stocks rally broadly
						</p>
						<div class="flex items-center gap-2">
							<span class="h-1.5 w-1.5 rounded-full bg-muted-foreground/40"></span>
							<span class="text-[10px] font-medium text-muted-foreground">3 hr ago</span>
						</div>
						<p class="text-xs text-muted-foreground">
							AAPL announces $90B buyback program
						</p>
					</div>
				</div>
				<div class="p-7">
					<span
						class="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ls-text-muted)]"
					>
						Stay informed
					</span>
					<div class="mt-2 flex items-center justify-between">
						<h3 class="min-w-0 pr-2 font-display text-2xl font-bold text-[var(--ls-text)]">Market News</h3>
						<ArrowUpRight
							size={20}
							class="shrink-0 text-[var(--ls-text-secondary)] transition-all duration-300 group-hover:translate-x-1 group-hover:-translate-y-1 group-hover:text-[var(--ls-text)]"
						/>
					</div>
					<p class="mt-2 text-sm text-[var(--ls-text-secondary)]"
						>Headline feed and filings tagged to the tickers you hold.</p
					>
				</div>
			</a>
		</div>
	</div>
</section>
