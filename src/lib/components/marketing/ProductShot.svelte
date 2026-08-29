<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { t } from '$lib/i18n';
	import { positions, totals } from '$lib/data/portfolio';
	import Sparkline from './mock/Sparkline.svelte';

	// The clone mirrors the real app shell: nav on the left, KPIs + chart in
	// the middle, Open Positions top-right (each row with its sparkline in the
	// right corner — same pattern as the live watchlist). All figures come
	// from the provenance-tagged content graph; nothing hardcoded here.
	const NAV_MAIN = [
		{ label: 'Dashboard', active: true },
		{ label: 'Wallet' },
		{ label: 'Analytics' },
		{ label: 'Watchlist' },
		{ label: 'Trade History' }
	];
	const NAV_TOOLS = ['Calendar', 'Calculator', 'News'];

	const topPositions = $derived(positions.slice(0, 4));

	const kpis = [
		{ label: 'Total Value', value: `$${(totals.value / 1000).toFixed(1)}K`, tone: 'neutral' },
		{ label: 'Today', value: `${totals.dayPct >= 0 ? '+' : ''}${totals.dayPct.toFixed(2)}%`, tone: totals.dayPct >= 0 ? 'pos' : 'neg' },
		{ label: 'Open P&L', value: `+${totals.openPnlPct.toFixed(1)}%`, tone: 'pos' },
		{ label: 'Cost Basis', value: `$${(totals.costBasis / 1000).toFixed(1)}K`, tone: 'neutral' }
	] as const;

	const fmtPnl = (n: number) => `${n >= 0 ? '+' : '\u2212'}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
	const fmtPct = (p: number, qty: number, last: number, cost: number) =>
		`${((last * qty - cost * qty) / (cost * qty) * 100 >= 0 ? '+' : '')}${(((last * qty - cost * qty) / (cost * qty)) * 100).toFixed(1)}%`;

	const toneClass = (tone: string) =>
		tone === 'pos' ? 'text-[var(--ls-status-positive)]' : tone === 'neg' ? 'text-[var(--ls-status-negative)]' : 'text-[var(--ls-text)]';
</script>

<!--
	Future real-screenshot slot: drop a 2x capture at public/dashboard-shot.png and
	swap the clone below for <img src="/dashboard-shot.png" ... /> — same frame.
-->
<section class="relative border-y border-hairline bg-surface/40 py-20 md:py-28">
	<div class="mx-auto max-w-6xl px-4 sm:px-6">
		<div class="grid items-center gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,0.38fr)_minmax(0,1fr)]">
			<!-- Copy column (asymmetric — desktop left, mobile above) -->
			<div use:motionReveal>
				<p class="text-xs font-medium uppercase tracking-[0.2em] text-ink-3">
					{$t('landing.shot.eyebrow')}
				</p>
				<h2 class="mt-4 text-[2rem] font-semibold leading-[1.1] text-ink sm:text-[2.5rem]">
					{$t('landing.shot.title')}
				</h2>
				<p class="mt-4 text-[1.0625rem] leading-relaxed text-ink-2">
					{$t('landing.shot.sub')}
				</p>
			</div>

			<!-- Browser-framed dashboard clone -->
			<div use:motionReveal={{ delay: 150 }}>
				<div
					class="overflow-hidden rounded-xl border border-hairline bg-[var(--ls-card)] shadow-[0_24px_60px_-24px_rgba(0,0,0,0.28)]"
				>
					<!-- Chrome: traffic lights + URL -->
					<div class="flex items-center gap-3 border-b border-hairline px-4 py-2.5">
						<div class="flex gap-1.5" aria-hidden="true">
							<span class="size-2.5 rounded-full bg-[#ff5f57]"></span>
							<span class="size-2.5 rounded-full bg-[#febc2e]"></span>
							<span class="size-2.5 rounded-full bg-[#28c840]"></span>
						</div>
						<div class="mx-auto flex items-center gap-1.5 rounded-md border border-hairline px-3 py-0.5 text-[11px] text-ink-3">
							<span class="size-1.5 rounded-full bg-[var(--ls-status-positive)]"></span>
							app.valphasignet.xyz/dashboard
						</div>
						<div class="w-10"></div>
					</div>

					<!-- App shell: nav | main -->
					<div class="flex text-left">
						<!-- Sidebar -->
						<div class="hidden w-[132px] shrink-0 flex-col border-r border-hairline px-3 py-3 sm:flex">
							<div class="mb-3 px-1.5 text-[11px] font-semibold tracking-tight text-ink">ValphaSignet</div>
							{#each NAV_MAIN as item (item.label)}
								<div
									class="rounded-md px-1.5 py-1 text-[10.5px] font-medium {item.active
										? 'bg-[var(--ls-brand-primary)]/12 text-ink'
										: 'text-ink-3'}"
								>
									{item.label}
								</div>
							{/each}
							<div class="mt-2 px-1.5 text-[8.5px] font-medium uppercase tracking-wider text-ink-3 opacity-70">Tools</div>
							{#each NAV_TOOLS as label (label)}
								<div class="px-1.5 py-1 text-[10.5px] text-ink-3">{label}</div>
							{/each}
							<div class="mt-auto flex items-center gap-1.5 rounded-md border border-hairline px-1.5 py-1">
								<span class="size-4 rounded-full bg-[var(--ls-brand-secondary)]/30"></span>
								<span class="text-[9.5px] text-ink-3">Investor</span>
							</div>
						</div>

						<!-- Main column -->
						<div class="min-w-0 flex-1 p-3">
							<!-- Header row: search + actions -->
							<div class="mb-3 flex items-center gap-2">
								<div class="flex flex-1 items-center gap-1.5 rounded-md border border-hairline px-2 py-1 text-[10px] text-ink-3">
									<span aria-hidden="true">⌘K</span> Search symbols…
								</div>
								<div class="flex gap-1.5" aria-hidden="true">
									<span class="size-5 rounded-md border border-hairline"></span>
									<span class="size-5 rounded-md border border-hairline"></span>
									<span class="size-5 rounded-md bg-[var(--ls-brand-primary)]/15"></span>
								</div>
							</div>

							<!-- Row: KPI cards (left/center) + Open Positions (top-right) -->
							<div class="grid gap-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
								<!-- KPIs -->
								<div class="grid grid-cols-2 gap-2">
									{#each kpis as kpi (kpi.label)}
										<div class="rounded-lg border border-hairline px-2.5 py-2">
											<div class="text-[8.5px] font-medium uppercase tracking-wider text-ink-3">{kpi.label}</div>
											<div class="mt-0.5 text-[15px] font-semibold tabular-nums {toneClass(kpi.tone)}">{kpi.value}</div>
										</div>
									{/each}
								</div>

								<!-- Open Positions with corner sparklines -->
								<div class="rounded-lg border border-hairline">
									<div class="border-b border-hairline px-2.5 py-1.5 text-[9px] font-semibold uppercase tracking-wider text-ink-3">
										Open Positions
									</div>
									<div class="divide-y divide-hairline/60">
										{#each topPositions as pos (pos.symbol)}
											<div class="flex items-center gap-2 px-2.5 py-1.5">
												<div class="min-w-0 flex-1">
													<div class="text-[11px] font-semibold text-ink">{pos.symbol}</div>
													<div class="text-[9.5px] tabular-nums {pos.openPnl >= 0 ? 'text-[var(--ls-status-positive)]' : 'text-[var(--ls-status-negative)]'}">
														{fmtPnl(pos.openPnl)} <span class="opacity-70">{fmtPct(pos.dayPct, pos.qty, pos.last, pos.costBasis)}</span>
													</div>
												</div>
												<!-- sparkline hugs the row's right corner -->
												<Sparkline
													values={pos.spark}
													width={56}
													height={18}
													tone={pos.dayPct >= 0 ? 'positive' : 'negative'}
													fill
												/>
											</div>
										{/each}
									</div>
								</div>
							</div>

							<!-- Bottom: chart area (visual stand-in with real spark data, area-filled) -->
							<div class="mt-2.5 rounded-lg border border-hairline px-2.5 pb-1 pt-2">
								<div class="mb-1 flex items-center justify-between text-[9px] text-ink-3">
									<span class="font-semibold uppercase tracking-wider">NVDA · 1Y</span>
									<span class="tabular-nums">{fmtPct(0, positions[0].qty, positions[0].last, positions[0].costBasis)} all-time</span>
								</div>
								<Sparkline values={positions[0].spark} width={520} height={44} tone="emphasis" fill class="w-full" />
							</div>
						</div>
					</div>
				</div>
			</div>
		</div>
	</div>
</section>
