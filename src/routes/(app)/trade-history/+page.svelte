<script lang="ts">
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import type { ClosedTrade } from '$lib/db/types';
	import { lang, locale } from '$lib/i18n';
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

	type SortKey = 'symbol' | 'entry_price' | 'exit_price' | 'quantity' | 'pnl' | 'pnl_percent' | 'closed_at';
	let sortKey = $state<SortKey | null>('closed_at');
	let sortDir = $state<'asc' | 'desc'>('desc');
	let query = $state('');

	const currency = (n: number) =>
		n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
	const signedCurrency = (n: number) => `${n >= 0 ? '+' : '−'}${currency(Math.abs(n))}`;
	const signedPercent = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

	const sortedTrades = $derived.by<ClosedTrade[]>(() => {
		const q = query.trim().toLowerCase();
		let out = trades;
		if (q) {
			out = out.filter((t) => t.symbol.toLowerCase().includes(q));
		}
		if (!sortKey) return out;
		const factor = sortDir === 'asc' ? 1 : -1;
		return [...out].sort((a, b) => {
			const av = a[sortKey!];
			const bv = b[sortKey!];
			if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor;
			return String(av).localeCompare(String(bv)) * factor;
		});
	});

	const totalPnl = $derived(trades.reduce((sum, t) => sum + t.pnl, 0));
	const winCount = $derived(trades.filter((t) => t.pnl > 0).length);
	const lossCount = $derived(trades.filter((t) => t.pnl < 0).length);
	const winRate = $derived(trades.length > 0 ? (winCount / trades.length) * 100 : 0);

	function toggleSort(key: SortKey): void {
		if (sortKey === key) {
			sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = key;
			sortDir = 'desc';
		}
	}

	function sortIcon(key: SortKey): typeof ChevronsUpDown {
		if (sortKey !== key) return ChevronsUpDown;
		return sortDir === 'asc' ? ChevronUp : ChevronDown;
	}

	const columns: { k: SortKey; label: string; align: 'left' | 'right' }[] = [
		{ k: 'symbol', label: 'Symbol', align: 'left' },
		{ k: 'entry_price', label: 'Entry', align: 'right' },
		{ k: 'exit_price', label: 'Exit', align: 'right' },
		{ k: 'quantity', label: 'Qty', align: 'right' },
		{ k: 'pnl', label: 'P&L', align: 'right' },
		{ k: 'pnl_percent', label: 'P&L %', align: 'right' },
		{ k: 'closed_at', label: 'Closed', align: 'left' }
	];

	async function exportPdf(): Promise<void> {
		const pdfColumns: PdfColumn<ClosedTrade>[] = [
			{ header: 'Symbol', value: (t) => t.symbol, align: 'left' },
			{ header: 'Entry', value: (t) => currency(t.entry_price), align: 'right' },
			{ header: 'Exit', value: (t) => currency(t.exit_price), align: 'right' },
			{ header: 'Qty', value: (t) => t.quantity, align: 'right' },
			{ header: 'P&L', value: (t) => signedCurrency(t.pnl), align: 'right', textColor: (t) => t.pnl >= 0 ? [20, 184, 166] : [239, 68, 68] },
			{ header: 'P&L %', value: (t) => signedPercent(t.pnl_percent), align: 'right', textColor: (t) => t.pnl >= 0 ? [20, 184, 166] : [239, 68, 68] },
			{ header: 'Closed', value: (t) => new Date(t.closed_at).toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' }), align: 'left' }
		];
		exportPdfTable({
			title: 'Trade History',
			subtitle: `${trades.length} closed trade${trades.length === 1 ? '' : 's'}`,
			columns: pdfColumns,
			rows: sortedTrades,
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

<div class="space-y-6">
	<div class="flex items-center justify-between">
		<h1 class="text-2xl font-semibold">Trade History</h1>
				{#if canExport}
					<ExportButton label="Export PDF" disabled={trades.length === 0} onclick={exportPdf} />
				{/if}
	</div>

	<!-- Summary stats -->
	<div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
		<Card>
			<CardContent class="pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Total P&L</p>
				<p class="text-xl font-bold tabular-nums {totalPnl >= 0 ? 'text-chart-1' : 'text-chart-5'}">
					{signedCurrency(totalPnl)}
				</p>
			</CardContent>
		</Card>
		<Card>
			<CardContent class="pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Win Rate</p>
				<p class="text-xl font-bold tabular-nums">{winRate.toFixed(1)}%</p>
			</CardContent>
		</Card>
		<Card>
			<CardContent class="pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Wins</p>
				<p class="text-xl font-bold tabular-nums text-chart-1">{winCount}</p>
			</CardContent>
		</Card>
		<Card>
			<CardContent class="pt-5">
				<p class="text-xs font-medium uppercase tracking-wide text-muted-foreground">Losses</p>
				<p class="text-xl font-bold tabular-nums text-chart-5">{lossCount}</p>
			</CardContent>
		</Card>
	</div>

	<!-- Closed trades table -->
	<div class="flex flex-col gap-3">
		<div class="relative max-w-xs">
			<Input type="search" bind:value={query} placeholder="Filter by symbol…" class="pl-3" autocomplete="off" />
		</div>
		<Card>
			<CardContent class="p-0">
				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left">
								{#each columns as col (col.k)}
									{@const Icon = sortIcon(col.k)}
									<th class="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
										<button
											type="button"
											class="inline-flex items-center gap-1 hover:text-foreground {col.align === 'right' ? 'flex-row-reverse' : ''}"
											onclick={() => toggleSort(col.k)}
										>
											{col.label}
											<Icon class="h-3 w-3 {sortKey === col.k ? 'opacity-100' : 'opacity-40'}" />
										</button>
									</th>
								{/each}
							</tr>
						</thead>
						<tbody>
							{#if portfolio.isPending}
								{#each Array(4) as _, i (i)}
									<tr class="border-b">
										{#each Array(7) as __}
											<td class="px-3 py-2"><Skeleton class="h-4 w-16" /></td>
										{/each}
									</tr>
								{/each}
							{:else if sortedTrades.length > 0}
								{#each sortedTrades as t (t.id)}
									<tr class="border-b transition-colors hover:bg-accent/50">
										<td class="px-3 py-2 font-semibold">{t.symbol}</td>
										<td class="px-3 py-2 text-right tabular-nums">{currency(t.entry_price)}</td>
										<td class="px-3 py-2 text-right tabular-nums">{currency(t.exit_price)}</td>
										<td class="px-3 py-2 text-right tabular-nums">{t.quantity}</td>
										<td class="px-3 py-2 text-right tabular-nums {t.pnl >= 0 ? 'text-chart-1' : 'text-chart-5'}">
											{signedCurrency(t.pnl)}
										</td>
										<td class="px-3 py-2 text-right tabular-nums {t.pnl >= 0 ? 'text-chart-1' : 'text-chart-5'}">
											{signedPercent(t.pnl_percent)}
										</td>
										<td class="px-3 py-2 text-muted-foreground">
											{new Date(t.closed_at).toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' })}
										</td>
									</tr>
								{/each}
							{:else}
								<tr>
									<td colspan="7" class="px-3 py-6 text-center text-sm text-muted-foreground">
										{query ? `No trades match "${query}".` : 'No closed trades yet.'}
									</td>
								</tr>
							{/if}
						</tbody>
					</table>
				</div>
			</CardContent>
		</Card>
	</div>
</div>
