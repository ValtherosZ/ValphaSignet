<script lang="ts">
	import { goto } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import MoreVertical from '@lucide/svelte/icons/more-vertical';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import Search from '@lucide/svelte/icons/search';
	import StockLogo from '$lib/components/StockLogo.svelte';
	import { getQueryClient } from '$lib/queries/query-client';
	import { queryKeys } from '$lib/queries/keys';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import type { Holding, PortfolioResponse } from '$lib/queries/portfolio.svelte';
import { formatPrice } from '$lib/config/crypto';
import { toast } from 'svelte-sonner';
import { lang, locale } from '$lib/i18n';
	import { bff } from '$lib/api-client/index';

	let {
		holdings,
		getLivePrice,
		quotesLoaded = true,
		staleSymbols = new Set<string>()
	}: {
		holdings: Holding[];
		/** Accessor for the freshest live quote price for a symbol, if available.
		 *  Used to auto-sync the close exit price to the current mark when the user
		 *  hasn't manually edited it, so closing settles at the live price and the
		 *  total value stays flat instead of dropping by the mark/exit spread. */
		getLivePrice?: (symbol: string) => number | undefined;
		/** When false, P&L columns show "—" instead of misleading $0.00. */
		quotesLoaded?: boolean;
		/** Symbols served from the gateway's stale tier — badged "delayed"
		 *  (mirrors the watchlist) so a stale price never passes as live. */
		staleSymbols?: ReadonlySet<string>;
	} = $props();

	type SortKey = 'symbol' | 'shares' | 'price' | 'todayPnl' | 'value' | 'unrealizedPnl';
	let sortKey = $state<SortKey | null>(null);
	let sortDir = $state<'asc' | 'desc'>('asc');
	let query = $state('');
	const auth = useAuth();

	const currency = (n: number) =>
		n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
	const signedPercent = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;

	const rows = $derived.by<Holding[]>(() => {
		const q = query.trim().toLowerCase();
		let out = holdings;
		if (q) {
			out = out.filter((h) => `${h.symbol} ${h.name}`.toLowerCase().includes(q));
		}
		const key = sortKey;
		if (!key) return out;
		const factor = sortDir === 'asc' ? 1 : -1;
		return [...out].sort((a, b) => {
			const av = a[key];
			const bv = b[key];
			if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * factor;
			return String(av).localeCompare(String(bv)) * factor;
		});
	});

	function toggleSort(key: SortKey): void {
		if (sortKey === key) {
			sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		} else {
			sortKey = key;
			sortDir = 'asc';
		}
	}

	function sortIcon(key: SortKey): typeof ChevronsUpDown {
		if (sortKey !== key) return ChevronsUpDown;
		return sortDir === 'asc' ? ChevronUp : ChevronDown;
	}

	// --- refresh helpers -----------------------------------------------------
	async function invalidateAll(): Promise<void> {
		const qc = getQueryClient();
		await Promise.all([
			qc.invalidateQueries({ queryKey: ['auth'] }),
			qc.invalidateQueries({ queryKey: queryKeys.quotes.all })
		]);
	}

	// --- Edit dialog ---------------------------------------------------------
	let editOpen = $state(false);
	let editTarget = $state<Holding | null>(null);
	let editQty = $state<number | ''>('');
	let editCost = $state<number | ''>('');
	let editError = $state<string | null>(null);
	let editSubmitting = $state(false);

	function openEdit(h: Holding): void {
		editTarget = h;
		editQty = h.shares;
		editCost = h.shares > 0 ? h.costBasis / h.shares : '';
		editError = null;
		editOpen = true;
	}

	async function submitEdit(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		if (!editTarget) return;
		const qty = Number(editQty);
		const cost = Number(editCost);
		if (!qty || qty <= 0 || !cost || cost <= 0) {
			editError = 'Enter a valid quantity and average cost.';
			return;
		}
		editSubmitting = true;
		editError = null;

		// Optimistic update: instantly update the position's qty/cost in the cache.
		const target = editTarget;
		const qc = getQueryClient();
		const portfolioKey = auth.userId
			? (['auth', auth.userId, ...queryKeys.portfolio.assets()] as const)
			: null;
		const prev = portfolioKey ? qc.getQueryData<PortfolioResponse>(portfolioKey) : undefined;
		if (portfolioKey && prev && target) {
			qc.setQueryData<PortfolioResponse>(portfolioKey, {
				...prev,
				positions: prev.positions.map((p) =>
					p.id === target.id ? { ...p, quantity: qty, average_cost: cost } : p
				)
			});
		}

		try {
			// SDK transport: ApiError carries the server's {error} message.
			await bff('/api/assets', {
				method: 'POST',
				body: {
					action: 'update',
					id: target.id,
					updates: { quantity: qty, average_cost: cost }
				}
			});
			await invalidateAll();
			toast.success(`${target.symbol} position updated.`);
			editOpen = false;
			editTarget = null;
		} catch (err) {
			// Rollback the optimistic update.
			if (portfolioKey && prev) qc.setQueryData(portfolioKey, prev);
			editError = err instanceof Error ? err.message : 'Failed to update position.';
		} finally {
			editSubmitting = false;
		}
	}

	// --- Close dialog --------------------------------------------------------
	let closeOpen = $state(false);
	let closeTarget = $state<Holding | null>(null);
	let closeExit = $state<number | ''>('');
	// True once the user manually edits the exit price. Until then, submit uses
	// the freshest live quote (getLivePrice) so closing tracks the current mark.
	let closeExitTouched = $state(false);
	let closeError = $state<string | null>(null);
	let closeSubmitting = $state(false);

	function openClose(h: Holding): void {
		closeTarget = h;
		closeExit = h.price;
		closeExitTouched = false;
		closeError = null;
		closeOpen = true;
	}

	// The effective mark: latest live quote if available, else the snapshot
	// captured when the dialog opened.
	const liveMark = $derived<number | undefined>(
		closeTarget ? (getLivePrice?.(closeTarget.symbol) ?? closeTarget.price) : undefined
	);
	// Live spread between the (auto-synced) mark and whatever the user typed.
	const markSpread = $derived.by(() => {
		if (!closeTarget || liveMark === undefined) return null;
		const exit = Number(closeExit);
		if (!exit) return null;
		return (exit - liveMark) * closeTarget.shares;
	});

	// Realized P&L if closed at the effective exit (auto-synced mark unless the
	// user edited). This is the gain/loss locked in vs the cost basis — the
	// number that actually moves when you close, distinct from total value
	// (which stays flat because the live mark already priced it in).
	const realizedPnl = $derived.by<{ usd: number; pct: number } | null>(() => {
		if (!closeTarget || closeTarget.costBasis <= 0) return null;
		const exit = Number(closeExit);
		if (!exit || exit <= 0) return null;
		const usd = exit * closeTarget.shares - closeTarget.costBasis;
		const pct = (usd / closeTarget.costBasis) * 100;
		return { usd, pct };
	});

	function fmtMoney(n: number): string {
		const sign = n >= 0 ? '+' : '-';
		return `${sign}$${Math.abs(n).toLocaleString(locale($lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
	}

	async function submitClose(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		if (!closeTarget) return;
		// If the user never manually edited the exit price, settle at the latest
		// live mark so closing tracks the current quote and total value stays
		// flat (instead of dropping by the stale-snapshot spread).
		let exit = Number(closeExit);
		if (!closeExitTouched && getLivePrice) {
			const mark = getLivePrice(closeTarget.symbol);
			if (mark && mark > 0) exit = mark;
		}
		if (!exit || exit <= 0) {
			closeError = 'Enter a valid exit price.';
			return;
		}
		closeSubmitting = true;
		closeError = null;

		// Optimistic update: instantly remove the position + credit cash.
		const qc = getQueryClient();
		const portfolioKey = auth.userId
			? (['auth', auth.userId, ...queryKeys.portfolio.assets()] as const)
			: null;
		const prev = portfolioKey ? qc.getQueryData<PortfolioResponse>(portfolioKey) : undefined;
		const target = closeTarget;
		if (portfolioKey && prev && target) {
			qc.setQueryData<PortfolioResponse>(portfolioKey, {
				...prev,
				positions: prev.positions.filter((p) => p.id !== target.id),
				cash: prev.cash + exit * target.shares
			});
		}

		try {
			await bff('/api/assets', {
				method: 'POST',
				body: {
					action: 'close',
					id: closeTarget.id,
					exitPrice: exit
				}
			});
			await invalidateAll();
			toast.success(
				`Closed ${closeTarget.symbol} at ${formatPrice(exit, closeTarget.symbol)}${realizedPnl ? ` · ${fmtMoney(realizedPnl.usd)} realized` : ''}.`
			);
			closeOpen = false;
			closeTarget = null;
		} catch (err) {
			// Rollback the optimistic update.
			if (portfolioKey && prev) qc.setQueryData(portfolioKey, prev);
			closeError = err instanceof Error ? err.message : 'Failed to close position.';
		} finally {
			closeSubmitting = false;
		}
	}

	function onRowClick(e: MouseEvent, h: Holding): void {
		// Don't navigate when the click came from the actions menu.
		if ((e.target as HTMLElement).closest('[data-no-row-click]')) return;
		goto(`/stock/${h.symbol}`);
	}
</script>

<div class="flex flex-col gap-3">
	<!-- Filter -->
	<div class="relative max-w-xs">
		<Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
		<Input
			type="search"
			bind:value={query}
			placeholder="Filter holdings…"
			class="pl-9"
			autocomplete="off"
		/>
	</div>

	<div class="overflow-x-auto">
		<table class="w-full text-sm">
			<thead>
				<tr class="border-b text-left">
					{#each [{ k: 'symbol' as const, label: 'Symbol', align: 'left' }, { k: 'shares' as const, label: 'Shares', align: 'right' }, { k: 'price' as const, label: 'Price', align: 'right' }, { k: 'todayPnl' as const, label: "Today's P&L", align: 'right' }, { k: 'value' as const, label: 'Value', align: 'right' }, { k: 'unrealizedPnl' as const, label: 'Total P&L', align: 'right' }] as col (col.k)}
					{@const Icon = sortIcon(col.k)}
						<th class="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground {col.align === 'right' ? 'text-right' : ''}">
							<button
								type="button"
								class="inline-flex items-center gap-1 hover:text-foreground {col.align === 'right'
									? 'flex-row-reverse'
									: ''}"
								onclick={() => toggleSort(col.k)}
							>
								{col.label}
								<Icon class="h-3 w-3 {sortKey === col.k ? 'opacity-100' : 'opacity-40'}" />
							</button>
						</th>
					{/each}
					<th class="w-10 px-3 py-2"></th>
				</tr>
			</thead>
			<tbody>
				{#each rows as h (h.id)}
					<tr
						class="cursor-pointer border-b transition-colors hover:bg-accent/50"
						role="button"
						tabindex="0"
						onclick={(e) => onRowClick(e, h)}
						onkeydown={(e) => {
							if (e.key === 'Enter' || e.key === ' ') {
								e.preventDefault();
								goto(`/stock/${h.symbol}`);
							}
						}}
					>
						<td class="px-3 py-2">
						<a href="/stock/{h.symbol}" class="flex items-center gap-2" data-no-row-click>
							<StockLogo symbol={h.symbol} size="sm" />
							<span class="min-w-0">
								<span class="block font-semibold">{h.symbol}</span>
								<span class="block truncate text-xs text-muted-foreground">{h.name}</span>
							</span>
						</a>
						</td>
						<td class="px-3 py-2 text-right tabular-nums">{h.shares}</td>
					<td class="px-3 py-2 text-right align-middle tabular-nums">
						{formatPrice(h.price, h.symbol)}
						{#if staleSymbols.has(h.symbol) && getLivePrice?.(h.symbol) === undefined}
							<span class="ml-1 align-middle text-[10px] text-muted-foreground">delayed</span>
						{/if}
					</td>
					<td
						class="px-3 py-2 text-right tabular-nums {quotesLoaded && h.todayPnl >= 0
							? 'text-chart-1'
							: quotesLoaded
								? 'text-chart-5'
								: 'text-muted-foreground'}"
					>
						{#if quotesLoaded}
							{currency(h.todayPnl)}
							<span class="text-xs opacity-70">({signedPercent(h.changePercent)})</span>
						{:else}
							—
						{/if}
					</td>
					<td class="px-3 py-2 text-right tabular-nums">{currency(h.value)}</td>
						<td
							class="px-3 py-2 text-right tabular-nums {quotesLoaded && h.unrealizedPnl >= 0
								? 'text-chart-1'
								: quotesLoaded
									? 'text-chart-5'
									: 'text-muted-foreground'}"
						>
							{#if quotesLoaded}
								{currency(h.unrealizedPnl)}
								<span class="text-xs opacity-70">({signedPercent(h.unrealizedPnlPercent)})</span>
							{:else}
								—
							{/if}
						</td>
						<td class="px-3 py-2 text-right" data-no-row-click>
							<DropdownMenu.Root>
								<DropdownMenu.Trigger class="text-muted-foreground hover:text-foreground">
									<MoreVertical class="h-4 w-4" />
								</DropdownMenu.Trigger>
								<DropdownMenu.Content align="end">
									<DropdownMenu.Item onclick={() => openEdit(h)}>Edit</DropdownMenu.Item>
									<DropdownMenu.Item
										class="text-red-600 focus:text-red-600"
										onclick={() => openClose(h)}>Close</DropdownMenu.Item
									>
								</DropdownMenu.Content>
							</DropdownMenu.Root>
						</td>
					</tr>
				{:else}
					<tr>
						<td colspan="7" class="px-3 py-6 text-center text-sm text-muted-foreground">
							{query ? `No holdings match "${query}".` : 'No holdings.'}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<!-- Edit dialog -->
<Dialog.Root bind:open={editOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Edit position — {editTarget?.symbol}</Dialog.Title>
			<Dialog.Description>Update the quantity and average cost.</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submitEdit} class="flex flex-col gap-4">
			<div class="flex flex-col gap-1.5">
				<Label for="edit-qty">Quantity</Label>
				<Input id="edit-qty" type="number" step="any" min="0" bind:value={editQty} placeholder="0" />
			</div>
			<div class="flex flex-col gap-1.5">
				<Label for="edit-cost">Average cost</Label>
				<Input id="edit-cost" type="number" step="any" min="0" bind:value={editCost} placeholder="0.00" />
			</div>
			{#if editError}
				<p class="text-xs text-destructive">{editError}</p>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (editOpen = false)} disabled={editSubmitting}>
					Cancel
				</Button>
				<Button type="submit" disabled={editSubmitting}>{editSubmitting ? 'Saving…' : 'Save'}</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>

<!-- Close dialog -->
<Dialog.Root bind:open={closeOpen}>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>Close position — {closeTarget?.symbol}</Dialog.Title>
			<Dialog.Description>
				Close this position at the exit price. Proceeds return to cash.
			</Dialog.Description>
		</Dialog.Header>
		<form onsubmit={submitClose} class="flex flex-col gap-4">
			<div class="flex flex-col gap-1.5">
				<div class="flex items-center justify-between">
					<Label for="close-exit">Exit price</Label>
					{#if liveMark !== undefined}
						<span class="text-xs text-muted-foreground tabular-nums">
							Live: <span class="font-medium text-foreground">
								${liveMark.toLocaleString(locale($lang), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
							</span>
						</span>
					{/if}
				</div>
				<Input
					id="close-exit"
					type="number"
					step="any"
					min="0"
					bind:value={closeExit}
					oninput={() => (closeExitTouched = true)}
					placeholder="0.00"
				/>
				{#if !closeExitTouched && liveMark !== undefined}
					<p class="text-xs text-muted-foreground">
						Auto-syncs to the live price at close. Edit to override.
					</p>
				{/if}
			{#if markSpread !== null && Math.abs(markSpread) >= 0.005}
				<p class="text-xs tabular-nums {markSpread >= 0 ? 'text-emerald-500' : 'text-red-500'}">
					Vs live mark: {fmtMoney(markSpread)}
				</p>
			{/if}
		</div>

		{#if realizedPnl}
			<div class="flex items-center justify-between rounded-lg border bg-muted/40 px-4 py-3">
				<div>
					<div class="text-xs text-muted-foreground">Realized P&amp;L</div>
					<div class="text-[11px] text-muted-foreground">gain locked in vs your cost basis</div>
				</div>
				<div class="text-right">
					<div class="text-lg font-bold tabular-nums {realizedPnl.usd >= 0 ? 'text-emerald-500' : 'text-red-500'}">
						{fmtMoney(realizedPnl.usd)}
					</div>
					<div class="text-xs tabular-nums {realizedPnl.usd >= 0 ? 'text-emerald-500' : 'text-red-500'}">
						{realizedPnl.pct >= 0 ? '+' : ''}{realizedPnl.pct.toFixed(2)}%
					</div>
				</div>
			</div>
			<p class="-mt-2 text-[11px] text-muted-foreground">
				Total value stays flat — this gain was already reflected in your live-marked position. Closing converts it to cash.
			</p>
		{/if}

			{#if closeError}
				<p class="text-xs text-destructive">{closeError}</p>
			{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (closeOpen = false)} disabled={closeSubmitting}>
					Cancel
				</Button>
				<Button type="submit" disabled={closeSubmitting}>
					{closeSubmitting ? 'Closing…' : 'Close position'}
				</Button>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
