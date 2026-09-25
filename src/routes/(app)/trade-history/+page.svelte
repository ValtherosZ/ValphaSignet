<script lang="ts">
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import TradesTable from '$lib/components/TradesTable.svelte';
	import type { ClosedTrade } from '$lib/db/types';
	import type { EquityTrade } from '$lib/queries/equity';
	import { RANGE_DEFS, rangeStart, rangeLabel } from '$lib/analytics/ranges';
	import type { RangeKey } from '$lib/analytics/types';
	import { lang, locale, t } from '$lib/i18n';
	import ExportButton from '$lib/components/ExportButton.svelte';
	import { exportPdfTable, type PdfColumn } from '$lib/export/pdf';
	import { useSubscription } from '$lib/queries/subscription.svelte';

	const portfolio = usePortfolio();
	const subscription = useSubscription();
	// Export PDF is a premium+ feature per the pricing page.
	const canExport = $derived(
		subscription.data?.status === 'premium' || subscription.data?.status === 'investor'
	);

	const trades = $derived(portfolio.data?.closedTrades ?? []);

	// Time-window filter — defaults to the last month so the table opens on a
	// manageable window; "All" restores the full history.
	let range = $state<RangeKey>('1m');

	const rangeTrades = $derived.by<ClosedTrade[]>(() => {
		const start = rangeStart(range);
		if (start === null) return trades;
		return trades.filter((t) => {
			const ts = new Date(t.closed_at).getTime();
			return !Number.isNaN(ts) && ts >= start;
		});
	});

	// Sorted + filtered output from the table (export reads exactly this).
	let visibleRows = $state<EquityTrade[]>([]);

	const currency = (n: number | undefined) =>
		typeof n === 'number'
			? n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
			: '—';
	const signedCurrency = (n: number) => `${n >= 0 ? '+' : '−'}${currency(Math.abs(n))}`;
	const signedPercent = (n: number | undefined) =>
		typeof n === 'number' ? `${n >= 0 ? '+' : ''}${n.toFixed(2)}%` : '—';

	// Summary cards describe the selected range, not the full history.
	const totalPnl = $derived(rangeTrades.reduce((sum, t) => sum + t.pnl, 0));
	const winCount = $derived(rangeTrades.filter((t) => t.pnl > 0).length);
	const lossCount = $derived(rangeTrades.filter((t) => t.pnl < 0).length);
	const winRate = $derived(rangeTrades.length > 0 ? (winCount / rangeTrades.length) * 100 : 0);

	const emptyMessage = $derived(
		range === 'all' ? 'No closed trades yet.' : `No closed trades in ${rangeLabel(range) === 'MTD' ? 'the month to date' : rangeLabel(range) === 'YTD' ? 'the year to date' : `the last ${rangeLabel(range).toLowerCase()}`}.`
	);

	async function exportPdf(): Promise<void> {
		const pdfColumns: PdfColumn<EquityTrade>[] = [
			{ header: 'Symbol', value: (t) => t.symbol, align: 'left' },
			{ header: 'Entry', value: (t) => currency(t.entry_price), align: 'right' },
			{ header: 'Exit', value: (t) => currency(t.exit_price), align: 'right' },
			{ header: 'Qty', value: (t) => (t.quantity == null ? '—' : t.quantity), align: 'right' },
			{ header: 'P&L', value: (t) => signedCurrency(t.pnl), align: 'right', textColor: (t) => t.pnl >= 0 ? [20, 184, 166] : [239, 68, 68] },
			{ header: 'P&L %', value: (t) => signedPercent(t.pnl_percent ?? 0), align: 'right', textColor: (t) => t.pnl >= 0 ? [20, 184, 166] : [239, 68, 68] },
			{ header: 'Closed', value: (t) => new Date(t.closed_at).toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' }), align: 'left' }
		];
		exportPdfTable({
			title: 'Trade History',
			subtitle: `${rangeLabel(range)} · ${visibleRows.length} closed trade${visibleRows.length === 1 ? '' : 's'}`,
			columns: pdfColumns,
			rows: visibleRows,
			summary: [
				{ label: 'Total P&L', value: signedCurrency(totalPnl), isPositive: totalPnl >= 0 },
				{ label: 'Win Rate', value: `${winRate.toFixed(1)}%` },
				{ label: 'Wins', value: String(winCount) },
				{ label: 'Losses', value: String(lossCount) }
			],
			filename: `valphasignet-trades-${new Date().toISOString().slice(0, 10)}.pdf`
		});
	}
</script>
<svelte:head>
	<title>{$t('page.tradeHistory.title')} — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-semibold">{$t('page.tradeHistory.title')}</h1>
		<div class="flex items-center gap-3">
			<!-- Range selector (segmented control, mirrors the Analytics hero) -->
			<div class="flex max-w-full overflow-x-auto rounded-lg border bg-muted/40 p-1">
				{#each RANGE_DEFS as r (r.value)}
					<button
						type="button"
						onclick={() => (range = r.value)}
						class="relative shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors
							{range === r.value
							? 'bg-background text-foreground shadow-sm'
							: 'text-muted-foreground hover:text-foreground'}"
					>
						{r.label}
					</button>
				{/each}
			</div>
			{#if canExport}
				<ExportButton label="Export PDF" disabled={rangeTrades.length === 0} onclick={exportPdf} />
			{/if}
		</div>
	</div>

	<!-- Summary stats (selected range) — skeleton while loading; $0.00 during
	     load previously read as "flat performance" instead of "still loading". -->
	<div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
		<Card>
			<CardContent class="space-y-2 pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total P&L</p>
				{#if portfolio.isPending}
					<Skeleton class="h-7 w-24" />
				{:else}
					<p class="text-xl font-bold tabular-nums {totalPnl >= 0 ? 'text-chart-1' : 'text-chart-5'}">
						{signedCurrency(totalPnl)}
					</p>
				{/if}
			</CardContent>
		</Card>
		<Card>
			<CardContent class="space-y-2 pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Win Rate</p>
				{#if portfolio.isPending}
					<Skeleton class="h-7 w-20" />
				{:else}
					<p class="text-xl font-bold tabular-nums">{winRate.toFixed(1)}%</p>
				{/if}
			</CardContent>
		</Card>
		<Card>
			<CardContent class="space-y-2 pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Wins</p>
				{#if portfolio.isPending}
					<Skeleton class="h-7 w-16" />
				{:else}
					<p class="text-xl font-bold tabular-nums text-chart-1">{winCount}</p>
				{/if}
			</CardContent>
		</Card>
		<Card>
			<CardContent class="space-y-2 pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Losses</p>
				{#if portfolio.isPending}
					<Skeleton class="h-7 w-16" />
				{:else}
					<p class="text-xl font-bold tabular-nums text-chart-5">{lossCount}</p>
				{/if}
			</CardContent>
		</Card>
	</div>

	<!-- Closed trades table -->
	<Card>
		<CardContent class="p-0">
			<div class="p-4">
				<TradesTable
					trades={rangeTrades}
					bind:visibleRows
					isPending={portfolio.isPending}
					{emptyMessage}
				/>
			</div>
		</CardContent>
	</Card>
</div>
