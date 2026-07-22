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
	import { useQuotes, usePortfolio, type Quote } from '$lib/queries/portfolio.svelte';
	import { sparklinesQueryOptions } from '$lib/queries/sparklines';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { toast } from 'svelte-sonner';

	let open = $state(false);

	let symbol = $state('');
	let name = $state('');
	let quantity = $state<number | ''>('');
	let avgCost = $state<number | ''>('');
	let submitting = $state(false);
	let error = $state<string | null>(null);

	const portfolio = usePortfolio();
	const quotes = useQuotes(() => (symbol ? [symbol] : []));
	const sparkQuery = createQuery(() => sparklinesQueryOptions(symbol ? [symbol] : [], 24));

	const cash = $derived(portfolio.data?.cash ?? 0);
	const quote: Quote | undefined = $derived(symbol ? quotes.data?.[symbol] : undefined);
	const spark = $derived((sparkQuery.data?.[symbol ?? ''] ?? []).map((p) => p.price));

	const total = $derived((Number(quantity) || 0) * (Number(avgCost) || 0));
	const affordable = $derived(total > 0 && total <= cash);
	const canSubmit = $derived(!!symbol && !!quantity && !!avgCost && total > 0 && affordable && !submitting);

	function fmtPrice(v?: number): string {
		return v == null
			? '—'
			: '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	function fmtPct(v?: number): string {
		return v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
	}

	function onPick(r: ScreenerResult): void {
		symbol = r.symbol;
		name = r.name ?? r.symbol;
		avgCost = '';
		error = null;
	}

	function reset(): void {
		symbol = '';
		name = '';
		quantity = '';
		avgCost = '';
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
		try {
			const res = await fetch('/api/assets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					symbol: symbol.toUpperCase(),
					quantity: qty,
					average_cost: cost,
					asset_type: 'stock',
					name
				})
			});
			if (!res.ok) {
				const j = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(j.error || `Failed (${res.status})`);
			}
			const qc = getQueryClient();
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
			const msg = err instanceof Error ? err.message : 'Failed to open position.';
			error = msg;
			toast.error(msg);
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
						{#if quote}
							<div class="tabular-nums leading-none">{fmtPrice(quote.price)}</div>
							<span
								class="mt-1 inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium {(quote.changePercent ?? 0) >= 0
									? 'bg-chart-1/15 text-chart-1'
									: 'bg-chart-5/15 text-chart-5'}"
							>
								{fmtPct(quote.changePercent)}
							</span>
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
				</div>
			{/if}

			<div class="grid grid-cols-2 gap-3">
				<div class="flex flex-col gap-1.5">
					<Label for="nt-qty">Quantity</Label>
					<Input id="nt-qty" type="number" step="any" min="0" bind:value={quantity} placeholder="0" class="h-9" />
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="nt-cost">Avg cost</Label>
					<Input id="nt-cost" type="number" step="any" min="0" bind:value={avgCost} placeholder="0.00" class="h-9" />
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
				<p class="-mt-2 text-xs text-chart-5">
					Exceeds available cash. <a href="/wallet" class="underline">Add funds on the Wallet page</a>.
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
