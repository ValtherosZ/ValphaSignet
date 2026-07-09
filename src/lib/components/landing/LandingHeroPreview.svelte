<script lang="ts">
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import TrendingDown from '@lucide/svelte/icons/trending-down';
	import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
	import Wallet from '@lucide/svelte/icons/wallet';
	import LineChart from '@lucide/svelte/icons/chart-line';
	import History from '@lucide/svelte/icons/history';

	const holdings = [
		{ symbol: 'AAPL', price: '189.42', change: '+1.24', up: true },
		{ symbol: 'NVDA', price: '880.15', change: '+3.87', up: true },
		{ symbol: 'TSLA', price: '172.08', change: '-0.92', up: false }
	];
</script>

<div
	class="hero-in relative w-full max-w-lg"
	style="animation-delay: 0.45s"
>
	<!-- Glow -->
	<div
		class="pointer-events-none absolute -inset-4 -z-10 rounded-3xl opacity-30 blur-2xl"
		style="background: linear-gradient(135deg, var(--ls-accent), var(--ls-accent-3));"
	></div>

	<!-- Browser frame -->
	<div
		class="overflow-hidden rounded-2xl border border-[var(--ls-border)] bg-[#0d0d22] shadow-2xl"
	>
		<!-- Title bar -->
		<div class="flex items-center gap-2 border-b border-[var(--ls-border)] px-4 py-3">
			<div class="flex gap-1.5">
				<span class="h-3 w-3 rounded-full bg-red-400/80"></span>
				<span class="h-3 w-3 rounded-full bg-yellow-400/80"></span>
				<span class="h-3 w-3 rounded-full bg-green-400/80"></span>
			</div>
			<div
				class="mx-auto flex items-center gap-1.5 rounded-md bg-white/5 px-3 py-1 text-[11px] text-[var(--ls-text-muted)]"
			>
				<span class="h-2.5 w-2.5 rounded-full bg-green-400/60"></span>
				valphasignet.xyz/dashboard
			</div>
		</div>

		<!-- Body: mini sidebar + content -->
		<div class="flex">
			<!-- Mini sidebar -->
			<div class="hidden w-12 shrink-0 flex-col items-center gap-4 border-r border-[var(--ls-border)] py-5 sm:flex">
				<div class="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ls-accent)]/20">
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
						<span class="font-display text-3xl font-bold text-white">$127,432</span>
						<span class="flex items-center gap-1 text-sm font-semibold text-[var(--ls-up)]">
							<TrendingUp size={14} />
							+2.34%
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
							d="M0,58 C20,55 40,52 60,50 C80,48 100,54 120,46 C140,38 160,42 180,34 C200,26 220,30 240,22 C260,14 280,18 300,12 L320,8 L320,80 L0,80 Z"
							fill="url(#spark-fill)"
						/>
						<path
							d="M0,58 C20,55 40,52 60,50 C80,48 100,54 120,46 C140,38 160,42 180,34 C200,26 220,30 240,22 C260,14 280,18 300,12 L320,8"
							fill="none"
							stroke="#10b981"
							stroke-width="2"
							stroke-linecap="round"
						/>
					</svg>
				</div>

				<!-- Holdings list -->
				<div class="space-y-2">
					{#each holdings as h}
						<div class="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
							<span class="text-sm font-semibold text-white">{h.symbol}</span>
							<div class="flex items-center gap-3">
								<span class="text-sm text-[var(--ls-text-secondary)]">${h.price}</span>
								<span
									class="flex items-center gap-0.5 text-xs font-semibold {h.up
										? 'text-[var(--ls-up)]'
										: 'text-[var(--ls-down)]'}"
								>
									{#if h.up}
										<TrendingUp size={12} />
									{:else}
										<TrendingDown size={12} />
									{/if}
									{h.change}%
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
		class="hero-in absolute -right-3 top-20 hidden rounded-xl border border-[var(--ls-border)] bg-[#0d0d22] px-3 py-2 shadow-xl sm:block"
		style="animation-delay: 0.8s"
	>
		<div class="flex items-center gap-2">
			<span class="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--ls-up)]/20">
				<TrendingUp size={12} class="text-[var(--ls-up)]" />
			</span>
			<div>
				<p class="text-[10px] text-[var(--ls-text-muted)]">Alert</p>
				<p class="text-xs font-semibold text-white">NVDA +3.87%</p>
			</div>
		</div>
	</div>
</div>
