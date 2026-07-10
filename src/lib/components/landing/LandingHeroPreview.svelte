<script lang="ts">
	import { animate } from 'motion';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
	import Wallet from '@lucide/svelte/icons/wallet';
	import LineChart from '@lucide/svelte/icons/chart-line';
	import History from '@lucide/svelte/icons/history';

	const TARGET_VALUE = 127_432;
	const BASE_HOLDINGS = [
		{ symbol: 'AAPL', price: 189.42, change: 1.24 },
		{ symbol: 'NVDA', price: 880.15, change: 3.87 },
		{ symbol: 'TSLA', price: 172.08, change: -0.92 }
	];

	let portfolioValue = $state(0);
	let portfolioPct = $state(2.34);
	let holdings = $state(BASE_HOLDINGS.map((h) => ({ ...h })));
	let alertVisible = $state(false);
	let sparkPath: SVGPathElement;
	let sparkFill: SVGPathElement;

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
			if (sparkPath) sparkPath.style.strokeDashoffset = '0';
			if (sparkFill) sparkFill.style.opacity = '1';
			alertVisible = true;
			return;
		}

		const stopCount = runCountUp(0, TARGET_VALUE, 1.8, (v) => {
			portfolioValue = v;
		});

		const drawTimer = setTimeout(() => {
			if (sparkPath) {
				animate(
					sparkPath,
					{ pathLength: [0, 1] },
					{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }
				);
			}
			if (sparkFill) {
				animate(sparkFill, { opacity: [0, 1] }, { duration: 0.8, delay: 0.4 });
			}
		}, 500);

		const alertTimer = setTimeout(() => {
			alertVisible = true;
		}, 2100);

		const tickTimer = setInterval(tickPrices, 2500);

		return () => {
			stopCount();
			clearTimeout(drawTimer);
			clearTimeout(alertTimer);
			clearInterval(tickTimer);
		};
	});
</script>

<div class="relative w-full max-w-lg">
	<!-- Glow -->
	<div
		class="pointer-events-none absolute -inset-4 -z-10 rounded-3xl opacity-30 blur-2xl"
		style="background: linear-gradient(135deg, #14b8a6, #2dd4bf);"
	></div>

	<!-- Browser frame -->
	<div class="overflow-hidden rounded-2xl border border-[var(--ls-border)] bg-white shadow-2xl">
		<!-- Title bar -->
		<div class="flex items-center gap-2 border-b border-[var(--ls-border)] px-4 py-3">
			<div class="flex gap-1.5">
				<span class="h-3 w-3 rounded-full bg-red-400/80"></span>
				<span class="h-3 w-3 rounded-full bg-yellow-400/80"></span>
				<span class="h-3 w-3 rounded-full bg-green-400/80"></span>
			</div>
			<div
				class="mx-auto flex items-center gap-1.5 rounded-md bg-black/5 px-3 py-1 text-[11px] text-[var(--ls-text-muted)]"
			>
				<span class="h-2.5 w-2.5 rounded-full bg-green-400/60"></span>
				valphasignet.xyz/dashboard
			</div>
		</div>

		<!-- Body: mini sidebar + content -->
		<div class="flex">
			<!-- Mini sidebar -->
			<div class="hidden w-12 shrink-0 flex-col items-center gap-4 border-r border-[var(--ls-border)] py-5 sm:flex">
				<div class="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-500/15">
					<LayoutDashboard size={14} class="text-[var(--ls-accent-3)]" />
				</div>
				<Wallet size={14} class="text-[var(--ls-text-muted)]" />
				<LineChart size={14} class="text-[var(--ls-text-muted)]" />
				<History size={14} class="text-[var(--ls-text-muted)]" />
			</div>

			<!-- Content -->
			<div class="flex-1 p-5">
				<!-- Portfolio summary -->
				<div class="mb-4">
					<p class="text-[11px] uppercase tracking-wide text-[var(--ls-text-muted)]">
						Cash + Open P&amp;L
					</p>
					<div class="mt-1 flex items-baseline gap-3">
						<span class="font-display text-3xl font-bold tabular-nums text-[var(--ls-text)]"
							>{fmtVal(portfolioValue)}</span
						>
						<span
							class="flex items-center gap-1 text-sm font-semibold tabular-nums {portfolioPct >= 0
								? 'text-[var(--ls-up)]'
								: 'text-[var(--ls-down)]'}"
						>
							<TrendingUp size={14} />
							{fmtPct(portfolioPct)}%
						</span>
					</div>
				</div>

				<!-- Sparkline chart -->
				<div class="relative mb-4 h-20 w-full">
					<svg viewBox="0 0 320 80" class="h-full w-full" preserveAspectRatio="none">
						<defs>
							<linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
								<stop offset="0%" stop-color="#10b981" stop-opacity="0.25" />
								<stop offset="100%" stop-color="#10b981" stop-opacity="0" />
							</linearGradient>
						</defs>
						<path
							bind:this={sparkFill}
							d="M0,58 C20,55 40,52 60,50 C80,48 100,54 120,46 C140,38 160,42 180,34 C200,26 220,30 240,22 C260,14 280,18 300,12 L320,8 L320,80 L0,80 Z"
							fill="url(#spark-fill)"
							style="opacity: 0;"
						/>
						<path
							bind:this={sparkPath}
							d="M0,58 C20,55 40,52 60,50 C80,48 100,54 120,46 C140,38 160,42 180,34 C200,26 220,30 240,22 C260,14 280,18 300,12 L320,8"
							fill="none"
							stroke="#10b981"
							stroke-width="2"
							stroke-linecap="round"
							pathLength={1}
							style="stroke-dasharray: 1; stroke-dashoffset: 1;"
						/>
					</svg>
				</div>

				<!-- Holdings list -->
				<div class="space-y-2">
					{#each holdings as h (h.symbol)}
						<div class="flex items-center justify-between rounded-lg bg-black/5 px-3 py-2">
							<span class="text-sm font-semibold text-[var(--ls-text)]">{h.symbol}</span>
							<div class="flex items-center gap-3">
								<span class="text-sm tabular-nums text-[var(--ls-text-secondary)]"
									>${fmtPrice(h.price)}</span
								>
								<span
									class="flex items-center gap-0.5 text-xs font-semibold tabular-nums {h.change >= 0
										? 'text-[var(--ls-up)]'
										: 'text-[var(--ls-down)]'}"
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
		class="absolute -right-3 top-20 hidden rounded-xl border border-[var(--ls-border)] bg-white px-3 py-2 shadow-xl transition-all duration-500 ease-out sm:block {alertVisible
			? 'translate-x-0 opacity-100'
			: 'translate-x-6 opacity-0'}"
	>
		<div class="flex items-center gap-2">
			<span class="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--ls-up)]/20">
				<TrendingUp size={12} class="text-[var(--ls-up)]" />
			</span>
			<div>
				<p class="text-[10px] text-[var(--ls-text-muted)]">Alert</p>
				<p class="text-xs font-semibold tabular-nums text-[var(--ls-text)]">
					NVDA +{holdings[1]?.change.toFixed(2) ?? '3.87'}%
				</p>
			</div>
		</div>
	</div>
</div>
