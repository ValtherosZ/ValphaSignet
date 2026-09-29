<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Button } from '$lib/components/ui/button';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import { useQueryClient } from '@tanstack/svelte-query';
	import { lang, locale, t } from '$lib/i18n';
	import { bff } from '$lib/api-client/index';

	const qc = useQueryClient();

	type Mode = 'deposit' | 'set';
	let mode = $state<Mode>('deposit');
	let amount = $state<number | ''>('');
	let note = $state('');
	let submitting = $state(false);
	let errorMsg = $state<string | null>(null);
	let successMsg = $state<string | null>(null);

	async function submit(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		const value = Number(amount);
		if (!Number.isFinite(value) || value < 0 || (mode === 'deposit' && value === 0)) {
			errorMsg =
				mode === 'deposit' ? 'Enter a valid amount (greater than 0).' : 'Enter a valid amount (0 or more).';
			return;
		}
		submitting = true;
		errorMsg = null;
		successMsg = null;
		try {
			const body =
				mode === 'deposit'
					? { action: 'deposit', amount: value, note: note.trim() || null }
					: { action: 'setCash', amount: value };
			// Idempotency-Key guards the deposit against replays (double-click,
			// timeout+retry): the server no-ops a duplicate instead of
			// crediting cash twice. setCash is absolute (last-write-wins) but
			// sends the key anyway for a consistent trail.
			await bff('/api/assets', {
				method: 'POST',
				headers: { 'Idempotency-Key': crypto.randomUUID() },
				body
			});
			await qc.invalidateQueries({ queryKey: ['auth'] });
			const cur = value.toLocaleString(locale($lang), { style: 'currency', currency: 'USD' });
			successMsg =
				mode === 'deposit'
					? `Deposited ${cur}${note ? ` — ${note}` : ''}`
					: `Balance set to ${cur}`;
			amount = '';
			note = '';
			setTimeout(() => (successMsg = null), 4000);
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'Failed.';
		} finally {
			submitting = false;
		}
	}
</script>

<Card>
	<CardHeader>
		<CardTitle>{$t('page.wallet.cash')}</CardTitle>
	</CardHeader>
	<CardContent>
		<div class="mb-4 inline-flex rounded-lg border p-0.5">
			<button
				type="button"
				class="rounded-md px-3 py-1 text-sm transition-colors {mode === 'deposit'
					? 'bg-primary text-primary-foreground'
					: 'text-muted-foreground hover:text-foreground'}"
				onclick={() => (mode = 'deposit')}
			>{$t('page.wallet.deposit')}</button>
			<button
				type="button"
				class="rounded-md px-3 py-1 text-sm transition-colors {mode === 'set'
					? 'bg-primary text-primary-foreground'
					: 'text-muted-foreground hover:text-foreground'}"
				onclick={() => (mode = 'set')}
			>{$t('page.wallet.set')}</button>
		</div>

		<form onsubmit={submit} class="flex flex-col gap-3">
			<div class="grid gap-3 sm:grid-cols-2">
				<div class="flex flex-col gap-1.5">
					<Label for="cash-amount">{$t('page.wallet.amount')}</Label>
					<Input
						id="cash-amount"
						bind:value={amount}
						type="number"
						step="any"
						min="0"
						required
						placeholder="10000.00"
						disabled={submitting}
					/>
				</div>
				{#if mode === 'deposit'}
					<div class="flex flex-col gap-1.5">
						<Label for="cash-note">{$t('page.wallet.note')}</Label>
						<Input
							id="cash-note"
							bind:value={note}
							type="text"
							placeholder="e.g. bank transfer"
							disabled={submitting}
						/>
					</div>
				{/if}
			</div>

			<div>
				<Button type="submit" disabled={submitting}>
					{submitting ? $t('action.saving') : mode === 'deposit' ? $t('page.wallet.deposit') : $t('page.wallet.setBalance')}
				</Button>
			</div>

			{#if successMsg}
				<Alert>
					<CheckCircle2 class="size-4" />
					<AlertDescription>{successMsg}</AlertDescription>
				</Alert>
			{/if}
			{#if errorMsg}
				<Alert variant="destructive">
					<AlertCircle class="size-4" />
					<AlertDescription>{errorMsg}</AlertDescription>
				</Alert>
			{/if}
		</form>
	</CardContent>
</Card>
