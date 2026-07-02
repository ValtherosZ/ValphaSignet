<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Button } from '$lib/components/ui/button';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import { useQueryClient } from '@tanstack/svelte-query';

	const qc = useQueryClient();

	let amount = $state<number | ''>('');
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);
	let successMsg = $state<string | null>(null);

	async function setBalance(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		const value = Number(amount);
		if (!Number.isFinite(value) || value < 0) {
			errorMsg = 'Enter a valid amount (0 or more).';
			return;
		}
		submitting = true;
		errorMsg = null;
		successMsg = null;
		try {
			const res = await fetch('/api/assets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'setCash', amount: value })
			});
			if (!res.ok) {
				const j = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(j.error || `Failed (${res.status})`);
			}
			await qc.invalidateQueries({ queryKey: ['auth'] });
			successMsg = `Balance set to ${value.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`;
			amount = '';
			setTimeout(() => (successMsg = null), 4000);
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Failed to set balance.';
		} finally {
			submitting = false;
		}
	}
</script>

<Card>
	<CardHeader>
		<CardTitle>Set Balance</CardTitle>
	</CardHeader>
	<CardContent>
		<form onsubmit={setBalance} class="flex flex-wrap items-end gap-3">
			<div class="flex flex-col gap-1.5">
				<Label for="set-amount">Cash Balance</Label>
				<Input
					id="set-amount"
					bind:value={amount}
					type="number"
					step="any"
					min="0"
					required
					placeholder="10000.00"
					class="w-40"
					disabled={submitting}
				/>
			</div>
			<Button type="submit" disabled={submitting}>
				{submitting ? 'Setting…' : 'Set Balance'}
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
