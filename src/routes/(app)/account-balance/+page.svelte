<script lang="ts">
	import { useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Alert, AlertTitle, AlertDescription } from '$lib/components/ui/alert';
	import ArrowDownToLine from '@lucide/svelte/icons/arrow-down-to-line';
	import ArrowUpFromLine from '@lucide/svelte/icons/arrow-up-from-line';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useBalanceEntries } from '$lib/queries/balance-entries';
	import { getQueryClient } from '$lib/queries/query-client';
	import { queryKeys } from '$lib/queries/keys';
	import type { BalanceEntry } from '$lib/db/types';
	import { lang, locale } from '$lib/i18n';

	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));
	const auth = useAuth();
	const portfolio = usePortfolio();
	const balanceEntries = useBalanceEntries();

	const cash = $derived(portfolio.data?.cash ?? 0);

	const currency = (n: number) =>
		n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });

	// --- Transfer form -------------------------------------------------------
	let transferAmount = $state<number | ''>('');
	let transferType = $state<'deposit' | 'withdraw'>('deposit');
	let transferNote = $state('');
	let transferError = $state<string | null>(null);
	let transferSuccess = $state<string | null>(null);
	let transferSubmitting = $state(false);

	async function submitTransfer(e: SubmitEvent): Promise<void> {
		e.preventDefault();
		const amount = Number(transferAmount);
		if (!amount || amount <= 0) {
			transferError = 'Enter a positive amount.';
			return;
		}
		transferSubmitting = true;
		transferError = null;
		transferSuccess = null;
		try {
			const res = await fetch('/api/assets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action: transferType,
					amount,
					note: transferNote.trim() || undefined
				})
			});
			if (!res.ok) {
				const j = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(j.error || `Failed (${res.status})`);
			}
			const qc = getQueryClient();
			await Promise.all([
				qc.invalidateQueries({ queryKey: ['auth'] }),
				qc.invalidateQueries({ queryKey: queryKeys.portfolio.balanceEntries() })
			]);
			transferSuccess = `${transferType === 'deposit' ? 'Deposit' : 'Withdrawal'} of ${currency(amount)} successful.`;
			transferAmount = '';
			transferNote = '';
			setTimeout(() => (transferSuccess = null), 4000);
		} catch (err) {
			transferError = err instanceof Error ? err.message : 'Transfer failed.';
		} finally {
			transferSubmitting = false;
		}
	}

	// --- Delete entry --------------------------------------------------------
	let deletingId = $state<string | null>(null);

	async function deleteEntry(entry: BalanceEntry): Promise<void> {
		deletingId = entry.id;
		try {
			const res = await fetch('/api/assets', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'deleteBalanceEntry', id: entry.id })
			});
			if (!res.ok) {
				const j = (await res.json().catch(() => ({}))) as { error?: string };
				throw new Error(j.error || `Failed (${res.status})`);
			}
			const qc = getQueryClient();
			await Promise.all([
				qc.invalidateQueries({ queryKey: ['auth'] }),
				qc.invalidateQueries({ queryKey: queryKeys.portfolio.balanceEntries() })
			]);
		} catch {
			// ignore — the row stays visible
		} finally {
			deletingId = null;
		}
	}

	function entryBadgeVariant(type: BalanceEntry['type']): 'default' | 'secondary' | 'destructive' | 'outline' {
		if (type === 'deposit') return 'default';
		if (type === 'withdrawal') return 'destructive';
		return 'secondary';
	}
</script>
<svelte:head>
	<title>Account Balance — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<h1 class="text-2xl font-semibold">Account Balance</h1>

	<!-- Cash summary -->
	<Card>
		<CardHeader>
			<CardTitle class="text-sm font-medium text-muted-foreground">Available Cash</CardTitle>
		</CardHeader>
		<CardContent>
			{#if portfolio.isPending}
				<Skeleton class="h-9 w-40" />
			{:else}
				<p class="text-3xl font-bold tabular-nums">{currency(cash)}</p>
			{/if}
		</CardContent>
	</Card>

	<!-- Deposit / Withdraw form -->
	<Card>
		<CardHeader>
			<CardTitle>Deposit / Withdraw</CardTitle>
		</CardHeader>
		<CardContent>
			<form onsubmit={submitTransfer} class="flex flex-wrap items-end gap-3">
				<div class="flex gap-1">
					<Button
						type="button"
						size="sm"
						variant={transferType === 'deposit' ? 'default' : 'outline'}
						onclick={() => (transferType = 'deposit')}
						class="gap-1.5"
					>
						<ArrowDownToLine class="h-4 w-4" />
						Deposit
					</Button>
					<Button
						type="button"
						size="sm"
						variant={transferType === 'withdraw' ? 'default' : 'outline'}
						onclick={() => (transferType = 'withdraw')}
						class="gap-1.5"
					>
						<ArrowUpFromLine class="h-4 w-4" />
						Withdraw
					</Button>
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="transfer-amount">Amount</Label>
					<Input
						id="transfer-amount"
						type="number"
						step="any"
						min="0"
						bind:value={transferAmount}
						placeholder="0.00"
						class="w-36"
					/>
				</div>
				<div class="flex flex-col gap-1.5">
					<Label for="transfer-note">Note (optional)</Label>
					<Input
						id="transfer-note"
						bind:value={transferNote}
						placeholder="e.g. initial deposit"
						class="w-56"
					/>
				</div>
				<Button type="submit" disabled={transferSubmitting || !auth.isSignedIn}>
					{transferSubmitting ? 'Processing…' : 'Confirm'}
				</Button>
			</form>
			{#if transferSuccess}
				<Alert class="mt-3">
					<CheckCircle2 />
					<AlertTitle>Success</AlertTitle>
					<AlertDescription>{transferSuccess}</AlertDescription>
				</Alert>
			{/if}
			{#if transferError}
				<Alert variant="destructive" class="mt-3">
					<AlertCircle />
					<AlertTitle>Error</AlertTitle>
					<AlertDescription>{transferError}</AlertDescription>
				</Alert>
			{/if}
		</CardContent>
	</Card>

	<!-- Balance entries table -->
	<div>
		<h2 class="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
			Transaction Log
		</h2>
		<Card>
			<CardContent class="p-0">
				<div class="overflow-x-auto">
					<table class="w-full text-sm">
						<thead>
							<tr class="border-b text-left">
								<th class="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Date</th>
								<th class="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Type</th>
								<th class="px-4 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amount</th>
								<th class="px-4 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Balance</th>
								<th class="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Note</th>
								<th class="w-10 px-4 py-2"></th>
							</tr>
						</thead>
						<tbody>
							{#if balanceEntries.isPending}
								{#each Array(3) as _, i (i)}
									<tr class="border-b">
										<td class="px-4 py-2"><Skeleton class="h-4 w-24" /></td>
										<td class="px-4 py-2"><Skeleton class="h-5 w-16" /></td>
										<td class="px-4 py-2"><Skeleton class="ml-auto h-4 w-16" /></td>
										<td class="px-4 py-2"><Skeleton class="ml-auto h-4 w-20" /></td>
										<td class="px-4 py-2"></td>
										<td class="px-4 py-2"></td>
									</tr>
								{/each}
							{:else if balanceEntries.data && balanceEntries.data.length > 0}
								{#each balanceEntries.data as entry (entry.id)}
									<tr class="border-b transition-colors hover:bg-accent/50">
										<td class="px-4 py-2 tabular-nums text-muted-foreground">
											{new Date(entry.date).toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' })}
										</td>
										<td class="px-4 py-2">
											<Badge variant={entryBadgeVariant(entry.type)} class="capitalize">{entry.type}</Badge>
										</td>
										<td class="px-4 py-2 text-right tabular-nums {entry.amount !== null && entry.type === 'withdrawal' ? 'text-chart-5' : 'text-chart-1'}">
											{entry.amount !== null ? `${entry.type === 'withdrawal' ? '−' : '+'}${currency(entry.amount)}` : '—'}
										</td>
										<td class="px-4 py-2 text-right tabular-nums">{currency(entry.balance)}</td>
										<td class="px-4 py-2 text-muted-foreground">{entry.note ?? ''}</td>
										<td class="px-4 py-2 text-right">
											<button
												type="button"
												class="text-muted-foreground hover:text-destructive disabled:opacity-40"
												onclick={() => deleteEntry(entry)}
												disabled={deletingId === entry.id}
												aria-label="Delete entry"
											>
												<Trash2 class="h-4 w-4" />
											</button>
										</td>
									</tr>
								{/each}
							{:else}
								<tr>
									<td colspan="6" class="px-4 py-6 text-center text-sm text-muted-foreground">
										No transactions yet. Make a deposit to get started.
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
