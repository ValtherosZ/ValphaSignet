<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import Plus from '@lucide/svelte/icons/plus';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import type { ScreenerResult } from '$lib/queries/screener';
	import { getQueryClient } from '$lib/queries/query-client';
	import { queryKeys } from '$lib/queries/keys';

	let open = $state(false);

	let symbol = $state('');
	let name = $state('');
	let quantity = $state<number | ''>('');
	let avgCost = $state<number | ''>('');
	let submitting = $state(false);
	let error = $state<string | null>(null);

	function onPick(r: ScreenerResult): void {
		symbol = r.symbol;
		name = r.name ?? r.symbol;
		// Prefill average cost from the live price (editable).
		avgCost = r.price;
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
			// Refresh the portfolio + quotes (cash & positions changed).
			const qc = getQueryClient();
			await Promise.all([
				qc.invalidateQueries({ queryKey: ['auth'] }),
				qc.invalidateQueries({ queryKey: queryKeys.quotes.all })
			]);
			open = false;
			reset();
		} catch (err) {
			error = err instanceof Error ? err.message : 'Failed to open position.';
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
	<Dialog.Content class="sm:max-w-2xl">
		<Dialog.Header>
			<Dialog.Title>New Trade</Dialog.Title>
			<Dialog.Description>
				Find a symbol on the right, then enter your fill details on the left.
			</Dialog.Description>
		</Dialog.Header>

		<form onsubmit={submit} class="grid gap-4 sm:grid-cols-2">
			<!-- Left: trade fields -->
			<div class="flex flex-col gap-3">
				<div class="flex flex-col gap-1.5">
					<Label for="nt-symbol">Symbol</Label>
					<Input
						id="nt-symbol"
						value={symbol}
						readonly
						placeholder="Pick from search →"
						class="font-semibold"
					/>
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="nt-qty">Quantity</Label>
					<Input
						id="nt-qty"
						type="number"
						step="any"
						min="0"
						bind:value={quantity}
						placeholder="0"
					/>
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="nt-cost">Average cost</Label>
					<Input
						id="nt-cost"
						type="number"
						step="any"
						min="0"
						bind:value={avgCost}
						placeholder="0.00"
					/>
				</div>
				{#if error}
					<p class="text-xs text-destructive">{error}</p>
				{/if}
			</div>

			<!-- Right: live symbol search -->
			<div class="flex flex-col gap-2">
				<Label>Find symbol</Label>
				<SymbolSearch onselect={onPick} />
			</div>

			<!-- Footer spans both columns -->
			<div class="col-span-full flex justify-end gap-2 pt-2">
				<Button type="button" variant="outline" onclick={() => (open = false)} disabled={submitting}>
					Cancel
				</Button>
				<Button type="submit" disabled={submitting || !symbol}>
					{#if submitting}Saving…{:else}Add Position{/if}
				</Button>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
