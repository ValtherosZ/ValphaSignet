<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Button } from '$lib/components/ui/button';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import { useQueryClient } from '@tanstack/svelte-query';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { usePortfolioWithQuotes } from '$lib/queries/portfolio.svelte';

	const auth = useAuth();
	const qc = useQueryClient();
	const portfolio = usePortfolioWithQuotes();

	const noCash = $derived(auth.isSignedIn && !portfolio.portfolioLoading && portfolio.cash <= 0);

	let symbol = $state('');
	let quantity = $state<number | ''>('');
	let averageCost = $state<number | ''>('');
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);
	let successMsg = $state<string | null>(null);

	async function addPosition(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		const sym = symbol.trim().toUpperCase();
		const qty = Number(quantity);
		const cost = Number(averageCost);
		if (!sym || !qty || qty <= 0 || !cost || cost <= 0) {
			errorMsg = 'Enter valid symbol, quantity, and cost.';
			return;
		}
		submitting = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await fetch('/api/assets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ symbol: sym, quantity: qty, average_cost: cost })
			});
			if (!res.ok) {
				const j = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(j.error || `Failed (${res.status})`);
			}
			await Promise.all([
				qc.invalidateQueries({ queryKey: ['auth'] }),
				qc.invalidateQueries({ queryKey: ['quotes'] })
			]);
			successMsg = `Added ${qty} ${sym} @ $${cost.toFixed(2)}`;
			symbol = '';
			quantity = '';
			averageCost = '';
			setTimeout(() => (successMsg = null), 4000);
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Failed to add position.';
		} finally {
			submitting = false;
		}
	}
</script>

<Card>
	<CardHeader>
		<CardTitle>Add Position</CardTitle>
	</CardHeader>
	<CardContent>
		{#if noCash}
			<Alert variant="destructive" class="mb-4">
				<AlertCircle class="size-4" />
				<AlertDescription>
					No buying power. Set your cash balance above first.
				</AlertDescription>
			</Alert>
		{/if}
		<form onsubmit={addPosition} class="flex flex-wrap items-end gap-3">
			<div class="flex flex-col gap-1.5">
				<Label for="symbol">Symbol</Label>
				<Input
					id="symbol"
					bind:value={symbol}
					required
					placeholder="AAPL"
					class="w-28"
					disabled={submitting || noCash}
				/>
			</div>
			<div class="flex flex-col gap-1.5">
				<Label for="quantity">Quantity</Label>
				<Input
					id="quantity"
					bind:value={quantity}
					type="number"
					step="any"
					min="0"
					required
					placeholder="10"
					class="w-28"
					disabled={submitting || noCash}
				/>
			</div>
			<div class="flex flex-col gap-1.5">
				<Label for="average_cost">Avg Cost</Label>
				<Input
					id="average_cost"
					bind:value={averageCost}
					type="number"
					step="any"
					min="0"
					required
					placeholder="150.00"
					class="w-28"
					disabled={submitting || noCash}
				/>
			</div>
			<Button type="submit" disabled={submitting || !auth.isSignedIn || noCash}>
				{noCash ? 'Set balance first' : submitting ? 'Adding…' : 'Add Position'}
			</Button>
		</form>
		{#if successMsg}
			<Alert class="mt-3">
				<CheckCircle2 class="size-4" />
				<AlertDescription>{successMsg}</AlertDescription>
			</Alert>
		{/if}
		{#if errorMsg}
			<Alert variant="destructive" class="mt-3">
				<AlertCircle class="size-4" />
				<AlertDescription>{errorMsg}</AlertDescription>
			</Alert>
		{/if}
	</CardContent>
</Card>
