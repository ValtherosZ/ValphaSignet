<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { createQuery } from '@tanstack/svelte-query';
	import Plus from '@lucide/svelte/icons/plus';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import Sparkline from '$lib/components/Sparkline.svelte';
	import type { ScreenerResult } from '$lib/queries/screener';
	import { getQueryClient } from '$lib/queries/query-client';
	import { queryKeys } from '$lib/queries/keys';
	import { useQuotes, usePortfolio, type Quote, type PortfolioResponse } from '$lib/queries/portfolio.svelte';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { bff } from '$lib/api-client/index';
	import { useLiveTrades } from '$lib/live/use-live-trades.svelte';
	import { fetchEngineQuotes } from '$lib/engine-fetch';
	import { isCryptoSymbol, formatPrice, cryptoBase, isLikelyStockBase } from '$lib/config/crypto';
	import type { Asset } from '$lib/db/types';
	import { sparklinesQueryOptions } from '$lib/queries/sparklines';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { toast } from 'svelte-sonner';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import { isLimitError, limitToast, limitOr } from '$lib/limit-utils';

	let open = $state(false);

	let symbol = $state('');
	let name = $state('');
	let quantity = $state<number | ''>('');
	let avgCost = $state<number | ''>('');
	let avgCostTouched = $state(false);
	let ownQuote = $state<Quote | null>(null);
	let pickSeq = 0;
	let submitting = $state(false);
	let error = $state<string | null>(null);

	const auth = useAuth();
	const portfolio = usePortfolio();
	const subscription = useSubscription();
	const quotes = useQuotes(() => (symbol ? [symbol] : []));
	const live = useLiveTrades(() => symbol);
	const sparkQuery = createQuery(() => sparklinesQueryOptions(symbol ? [symbol] : [], 24));

	// Tier gate: the server blocks NEW symbols past the position limit
	// (merging an existing position is always allowed). null = unlimited.
	const heldSymbols = $derived(
		new Set((portfolio.data?.positions ?? []).map((p) => p.symbol?.toUpperCase()).filter(Boolean))
	);
	const posLimit = $derived(limitOr(subscription.data?.limits?.positions, 5));
	const isNewSymbol = $derived(!!symbol && !heldSymbols.has(symbol.toUpperCase()));
	const atPosLimit = $derived(posLimit !== null && isNewSymbol && heldSymbols.size >= posLimit);

	const cash = $derived(portfolio.data?.cash ?? 0);
	const quote: Quote | undefined = $derived(symbol ? quotes.data?.[symbol] : undefined);
	const spark = $derived((sparkQuery.data?.[symbol ?? ''] ?? []).map((p) => p.price));
	// Crypto symbols (BTC-USD, …) are saved with asset_type 'crypto' so the
	// gateway routes quotes/history to Yahoo instead of Finnhub.
	const assetType = $derived(isCryptoSymbol(symbol) ? 'crypto' : 'stock');

	// Crypto-vs-stock confusion guard (the AAPL-USD lesson): when a picked
	// `-USD` pair's base is a famous stock ticker — or the user already holds
	// that base as a STOCK — flag it loudly before the position is saved.
	const likelyStockTypo = $derived.by(() => {
		if (!isCryptoSymbol(symbol)) return null;
		const base = cryptoBase(symbol);
		if (isLikelyStockBase(base)) return base;
		const heldStock = (portfolio.data?.positions ?? []).find(
			(p) => p.symbol?.toUpperCase() === base && p.asset_type === 'stock'
		);
		return heldStock ? base : null;
	});

	const total = $derived((Number(quantity) || 0) * (Number(avgCost) || 0));
	const affordable = $derived(total > 0 && total <= cash);
	const canSubmit = $derived(!!symbol && !!quantity && !!avgCost && total > 0 && affordable && !submitting && !atPosLimit);

	// Header display: prefer the polled quote (full day data), then the on-pick
	// fetch, then the live WS trade price. Stops the header saying "Loading…"
	// once ANY price source resolves (parity with the avg-cost effect below).
	const displayPrice = $derived<number | undefined>(
		quote?.price ?? ownQuote?.price ?? live.lastPrice ?? undefined
	);
	const displayChangePct = $derived<number | undefined>(
		quote?.changePercent ?? ownQuote?.changePercent ?? undefined
	);
	// Only the live stream has a price (no polled/own quote yet) → show a live
	// dot instead of a stale change% badge.
	const priceIsLiveOnly = $derived(
		displayPrice !== undefined && quote === undefined && ownQuote === null && live.lastPrice !== null
	);

	$effect(() => {
		if (avgCostTouched) return;
		const next = live.lastPrice ?? ownQuote?.price ?? quote?.price;
		if (typeof next === 'number' && Number.isFinite(next)) {
			avgCost = next;
		}
	});

	function fmtPrice(v?: number): string {
		return v == null
			? '—'
			: '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	function fmtPct(v?: number): string {
		return v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
	}

	async function onPick(r: ScreenerResult): Promise<void> {
		symbol = r.symbol;
		name = r.name ?? r.symbol;
		avgCost = '';
		avgCostTouched = false;
		ownQuote = null;
		error = null;

		const seq = ++pickSeq;
		const token = await auth.getToken();
		if (seq !== pickSeq || !token) return;
		try {
			const map = await fetchEngineQuotes([r.symbol], token);
			if (seq !== pickSeq) return;
			ownQuote = map[r.symbol.toUpperCase()] ?? null;
		} catch {
			/* fall back to shared useQuotes */
		}
	}

	function reset(): void {
		symbol = '';
		name = '';
		quantity = '';
		avgCost = '';
		avgCostTouched = false;
		ownQuote = null;
		submitting = false;
		error = null;
	}

	async function submit(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		error = null;
		const qty = Number(quantity);
		const cost = Number(avgCost);
		if (!symbol || !quantity || !avgCost || qty <= 0 || cost <= 0) {
			error = 'Pick a symbol and enter a valid quantity and average cost.';
			return;
		}
		submitting = true;

		// Optimistic update: instantly add the position + deduct cash in the cache.
		const qc = getQueryClient();
		const portfolioKey = auth.userId
			? (['auth', auth.userId, ...queryKeys.portfolio.assets()] as const)
			: null;
		const prev = portfolioKey ? qc.getQueryData<PortfolioResponse>(portfolioKey) : undefined;
		if (portfolioKey && prev) {
			qc.setQueryData<PortfolioResponse>(portfolioKey, {
				...prev,
				positions: [
					...prev.positions,
					{
						id: `tmp-${Date.now()}`,
						user_id: auth.userId ?? '',
						symbol: symbol.toUpperCase(),
						name: name || symbol.toUpperCase(),
						quantity: qty,
						average_cost: cost,
						asset_type: assetType,
						strategy_id: null,
						stop_loss: null,
						take_profit: null,
						is_active: true,
						created_at: new Date().toISOString(),
						updated_at: new Date().toISOString()
					} as Asset
				],
				cash: prev.cash - qty * cost
			});
		}

		try {
			// SDK transport: ApiError (an Error subclass) surfaces the server
			// message to the outer catch below. Idempotency-Key: a replay of
			// THIS submit (double-click that beat the disabled flag, Enter
			// auto-repeat, timeout+retry after a succeeded call) must no-op
			// server-side — the merge RPC would otherwise double the position
			// AND the cash debit.
			await bff('/api/assets', {
				method: 'POST',
				headers: { 'Idempotency-Key': crypto.randomUUID() },
				body: {
					symbol: symbol.toUpperCase(),
					quantity: qty,
					average_cost: cost,
					asset_type: assetType,
					name
				}
			});
			await Promise.all([
				qc.invalidateQueries({ queryKey: ['auth'] }),
				qc.invalidateQueries({ queryKey: queryKeys.quotes.all })
			]);
			toast.success(`Added ${qty} ${symbol.toUpperCase()} @ $${cost.toFixed(2)}`, {
				description: 'Position opened'
			});
			open = false;
			reset();
		} catch (err) {
			// Rollback the optimistic update.
			if (portfolioKey && prev) qc.setQueryData(portfolioKey, prev);
			const msg = err instanceof Error ? err.message : 'Failed to open position.';
			error = msg;
			if (isLimitError(msg)) limitToast(msg);
			else toast.error(msg);
		} finally {
			submitting = false;
		}
	}
</script>

<Dialog.Root
	bind:open
	onOpenChange={(v) => {
		if (!v) reset();
	}}
>
	<Button class="gap-1.5" onclick={() => (open = true)}>
		<Plus class="h-4 w-4" />
		<span class="hidden sm:inline">New Trade</span>
	</Button>
	<Dialog.Content class="sm:max-w-md">
		<Dialog.Header>
			<Dialog.Title>New Trade</Dialog.Title>
			<Dialog.Description>Search a symbol, then enter your fill.</Dialog.Description>
		</Dialog.Header>

		<form onsubmit={submit} class="flex flex-col gap-4">
			<div class="flex flex-col gap-1.5">
				<Label>Find symbol</Label>
				<SymbolSearch onselect={onPick} />
			</div>

			{#if symbol}
				<div class="flex flex-col gap-2 border-t pt-3" use:motionReveal={{ y: 6 }}>
					<div class="flex items-start justify-between gap-3">
						<div class="min-w-0">
							<div class="font-semibold leading-none">{symbol}</div>
							<div class="truncate text-xs text-muted-foreground">{name}</div>
						</div>
					<div class="text-right">
						{#if displayPrice !== undefined}
							<div class="tabular-nums leading-none">{formatPrice(displayPrice, symbol)}</div>
							{#if displayChangePct !== undefined}
								<span
									class="mt-1 inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium {displayChangePct >= 0
										? 'bg-chart-1/15 text-chart-1'
										: 'bg-chart-5/15 text-chart-5'}"
								>
									{fmtPct(displayChangePct)}
								</span>
							{:else if priceIsLiveOnly}
								<span class="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-500">
									<span class="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500"></span>live
								</span>
							{/if}
						{:else if quotes.isError}
							<div class="tabular-nums leading-none text-muted-foreground">—</div>
						{:else}
							<span class="shimmer ml-auto text-sm tabular-nums text-muted-foreground">Loading…</span>
						{/if}
					</div>
				</div>
			{#if spark.length >= 2}
				<Sparkline values={spark} width={320} height={36} className="h-9 w-full" />
			{/if}
			{#if likelyStockTypo}
				<p class="rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-xs text-amber-600">
					<strong>{symbol}</strong> tracks a crypto token, not
					{likelyStockTypo} the stock — prices will look nothing alike.
					Double-check before adding.
				</p>
			{/if}
				</div>
			{/if}

			<div class="grid grid-cols-2 gap-3">
				<div class="flex flex-col gap-1.5">
					<Label for="nt-qty">Quantity</Label>
					<Input id="nt-qty" type="number" step="any" min="0" bind:value={quantity} placeholder="0" class="h-9" />
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="nt-cost">Avg cost</Label>
					<Input id="nt-cost" type="number" step="any" min="0" bind:value={avgCost} oninput={() => (avgCostTouched = true)} placeholder="0.00" class="h-9" />
				</div>
			</div>

			<div class="flex items-center justify-between border-t pt-3 text-sm tabular-nums">
				<span class="text-muted-foreground">
					Total <span class="font-medium text-foreground">{fmtPrice(total)}</span>
				</span>
				<span class={affordable || total <= 0 ? 'text-muted-foreground' : 'text-chart-5'}>
					Available {fmtPrice(cash)}
				</span>
			</div>
			{#if total > 0 && !affordable}
				<p class="mt-1 text-xs text-chart-5">
					Exceeds available cash. <a href="/wallet" class="underline">Add funds on the Wallet page</a>.
				</p>
			{/if}

		{#if atPosLimit}
			<p class="text-xs text-muted-foreground">
				Your plan allows up to {posLimit} positions. Merge an existing symbol or
				<a href="/pricing" class="underline">upgrade for more</a>.
			</p>
		{/if}

		{#if error}
			<p class="text-xs text-destructive">{error}</p>
		{/if}

			<div class="flex justify-end gap-2 pt-1">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={submitting}>
					Cancel
				</Button>
				<Button type="submit" disabled={!canSubmit}>
					{#if submitting}Saving…{:else}Add Position{/if}
				</Button>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
