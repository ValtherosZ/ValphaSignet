<script lang="ts">
	import { AreaChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import BarChart3 from '@lucide/svelte/icons/bar-chart-3';
	import LineChart from '@lucide/svelte/icons/chart-line';
	import History from '@lucide/svelte/icons/history';

	const TARGET_VALUE = 127_432;
	const BASE_HOLDINGS = [
		{ symbol: 'AAPL', price: 189.42, change: 1.24 },
		{ symbol: 'NVDA', price: 880.15, change: 3.87 },
		{ symbol: 'TSLA', price: 172.08, change: -0.92 }
	];

	const chartConfig = {
		value: { label: 'Portfolio', color: 'var(--chart-1)' }
	} satisfies Chart.ChartConfig;

	function generateEquityCurve(): { t: number; value: number }[] {
		const points: { t: number; value: number }[] = [];
		const start = 96_000;
		const now = Date.now();
		const dayMs = 86_400_000;
		for (let i = 0; i < 30; i++) {
			const progress = i / 29;
			const base = start + (TARGET_VALUE - start) * progress;
			const wave1 = Math.sin(i * 0.7) * 6500;
			const wave2 = Math.sin(i * 1.3 + 0.5) * 3800;
			const wave3 = Math.sin(i * 2.1 + 2) * 2000;
			const noise = (Math.random() - 0.5) * 2800;
			const value = Math.max(88_000, Math.round(base + wave1 + wave2 + wave3 + noise));
			points.push({ t: now - (29 - i) * dayMs, value });
		}
		points[29].value = TARGET_VALUE;
		return points;
	}

	const equityData = generateEquityCurve();

	let portfolioValue = $state(0);
	let portfolioPct = $state(2.34);
	let holdings = $state(BASE_HOLDINGS.map((h) => ({ ...h })));
	let alertVisible = $state(false);

	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	function fmtVal(n: number): string {
		return '$' + Math.round(n).toLocaleString('en-US');
	}

	function fmtPrice(n: number): string {
		return n.toFixed(2);
	}

	function fmtPct(n: number): string {
		return (n >= 0 ? '+' : '') + n.toFixed(2);
	}

	function tickPrices() {
		for (const h of holdings) {
			const delta = (Math.random() - 0.48) * (h.price * 0.004);
			h.price = Math.max(0.01, h.price + delta);
			h.change += (delta / h.price) * 100;
		}
		portfolioValue = Math.max(1000, portfolioValue + (Math.random() - 0.42) * 180);
		portfolioPct += (Math.random() - 0.48) * 0.07;
	}

	function runCountUp(
		from: number,
		to: number,
		duration: number,
		onUpdate: (v: number) => void
	): () => void {
		const start = performance.now();
		let raf = 0;
		function frame(now: number) {
			const t = Math.min(1, (now - start) / (duration * 1000));
			const eased = 1 - Math.pow(1 - t, 3);
			onUpdate(from + (to - from) * eased);
			if (t < 1) raf = requestAnimationFrame(frame);
		}
		raf = requestAnimationFrame(frame);
		return () => cancelAnimationFrame(raf);
	}

	$effect(() => {
		if (reduce) {
			portfolioValue = TARGET_VALUE;
			alertVisible = true;
			return;
		}

		const stopCount = runCountUp(0, TARGET_VALUE, 1.8, (v) => {
			portfolioValue = v;
		});

		const alertTimer = setTimeout(() => {
			alertVisible = true;
		}, 2100);

		const tickTimer = setInterval(tickPrices, 2500);

		return () => {
			stopCount();
			clearTimeout(alertTimer);
			clearInterval(tickTimer);
		};
	});
</script>

<div class="relative w-full max-w-xl">
	<!-- Glow -->
	<div
		class="pointer-events-none absolute -inset-4 -z-10 rounded-3xl opacity-30 blur-2xl"
		style="background: linear-gradient(135deg, #14b8a6, #2dd4bf);"
	></div>

	<!-- Browser frame -->
	<div class="overflow-hidden rounded-2xl border border-[var(--ls-border)] bg-card shadow-2xl ring-1 ring-foreground/10">
		<!-- Title bar -->
		<div class="flex items-center gap-2 border-b border-[var(--ls-border)] px-4 py-3">
			<div class="flex gap-1.5">
				<span class="h-3 w-3 rounded-full bg-red-400/80"></span>
				<span class="h-3 w-3 rounded-full bg-yellow-400/80"></span>
				<span class="h-3 w-3 rounded-full bg-green-400/80"></span>
			</div>
			<div
				class="mx-auto flex items-center gap-1.5 rounded-md bg-muted px-3 py-1 text-[11px] text-muted-foreground"
			>
				<span class="h-2.5 w-2.5 rounded-full bg-green-400/60"></span>
				valphasignet.xyz/dashboard
			</div>
		</div>

		<!-- Body: sidebar + content (scoped to dashboard theme) -->
		<div class="dashboard-theme flex">
			<!-- Sidebar -->
			<aside class="hidden w-44 shrink-0 flex-col border-r border-border sm:flex">
				<!-- Brand row -->
				<div class="flex items-center gap-2 px-4 py-3">
					<div class="flex h-6 w-6 items-center justify-center rounded-md bg-primary">
						<span class="text-[10px] font-bold text-primary-foreground">V</span>
					</div>
					<span class="text-xs font-bold text-foreground">ValphaSignet</span>
				</div>

				<!-- Section label -->
				<p class="px-3 pt-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
					Navigation
				</p>

				<!-- Nav items -->
				<nav class="flex flex-col gap-0.5 px-2">
					<div class="flex items-center gap-2.5 rounded-md bg-accent px-2.5 py-1.5 text-xs font-medium text-accent-foreground">
						<BarChart3 size={14} />
						Dashboard
					</div>
					<div class="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
						<LineChart size={14} />
						Analytics
					</div>
					<div class="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
						<History size={14} />
						Trade History
					</div>
				</nav>

				<!-- User footer -->
				<div class="mt-auto flex items-center gap-2.5 border-t border-border p-3">
					<div class="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
						T
					</div>
					<div>
						<p class="text-xs font-medium text-foreground">Trader</p>
						<p class="text-[10px] text-muted-foreground">Free plan</p>
					</div>
				</div>
			</aside>

			<!-- Content -->
			<div class="flex-1 p-5">
				<!-- Portfolio summary -->
				<div class="mb-4">
					<p class="text-[11px] uppercase tracking-wide text-muted-foreground">
						Cash + Open P&amp;L
					</p>
					<div class="mt-1 flex items-baseline gap-3">
						<span class="font-display text-3xl font-bold tabular-nums text-foreground"
							>{fmtVal(portfolioValue)}</span
						>
						<span
							class="flex items-center gap-1 text-sm font-semibold tabular-nums {portfolioPct >= 0
								? 'text-emerald-500'
								: 'text-red-500'}"
						>
							<TrendingUp size={14} />
							{fmtPct(portfolioPct)}%
						</span>
					</div>
				</div>

				<!-- Area chart -->
				<div class="chart-reveal relative mb-4 h-20 w-full overflow-hidden">
					<Chart.Container
						config={chartConfig}
						class="aspect-auto h-20 w-full overflow-hidden [&_.lc-axis-tick-label]:hidden [&_.lc-axis]:opacity-0 [&_.lc-grid]:opacity-0 [&_.lc-root-container]:!h-20"
					>
						<AreaChart
							data={equityData}
							x="t"
							series={[{ key: 'value', color: 'var(--color-value)' }]}
						/>
					</Chart.Container>
				</div>

				<!-- Holdings list -->
				<div class="space-y-2">
					{#each holdings as h (h.symbol)}
						<div class="flex items-center justify-between rounded-lg bg-muted/50 px-3 py-2">
							<span class="text-sm font-semibold text-foreground">{h.symbol}</span>
							<div class="flex items-center gap-3">
								<span class="text-sm tabular-nums text-muted-foreground"
									>${fmtPrice(h.price)}</span
								>
								<span
									class="flex items-center gap-0.5 text-xs font-semibold tabular-nums {h.change >= 0
										? 'text-emerald-500'
										: 'text-red-500'}"
								>
									{#if h.change >= 0}
										<TrendingUp size={12} />
									{:else}
										<TrendingDown size={12} />
									{/if}
									{fmtPct(h.change)}%
								</span>
							</div>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>

	<!-- Floating alert badge -->
	<div
		class="absolute -right-3 top-20 hidden rounded-xl border border-border bg-card px-3 py-2 shadow-xl transition-all duration-500 ease-out sm:block {alertVisible
			? 'translate-x-0 opacity-100'
			: 'translate-x-6 opacity-0'}"
	>
		<div class="flex items-center gap-2">
			<span class="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/20">
				<TrendingUp size={12} class="text-emerald-500" />
			</span>
			<div>
				<p class="text-[10px] text-muted-foreground">Alert</p>
				<p class="text-xs font-semibold tabular-nums text-foreground">
					NVDA +{holdings[1]?.change.toFixed(2) ?? '3.87'}%
				</p>
			</div>
		</div>
	</div>
</div>

<style>
	.chart-reveal :global(.lc-root-container) {
		animation: chart-clip 1.5s cubic-bezier(0.22, 1, 0.36, 1) both;
		animation-delay: 0.4s;
	}
	@keyframes chart-clip {
		from {
			clip-path: inset(0 100% 0 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.chart-reveal :global(.lc-root-container) {
			animation: none;
		}
	}
</style>
