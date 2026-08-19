<script lang="ts">
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { Button } from '$lib/components/ui/button';
	import { Tabs, TabsContent, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import type { ScreenerResult } from '$lib/queries/screener';
	import { usePortfolioWithQuotes } from '$lib/queries/portfolio.svelte';
	import {
		positionSize,
		pnl,
		riskReward,
		type RiskMode,
		type Direction
	} from '$lib/calc/trade';
	import { lang, locale } from '$lib/i18n';

	const portfolio = usePortfolioWithQuotes();

	let pickedSymbol = $state('');

	// Position Size inputs
	let equity = $state<number | ''>('');
	let riskMode = $state<RiskMode>('percent');
	let riskValue = $state<number | ''>(1);
	let sizeEntry = $state<number | ''>('');
	let stop = $state<number | ''>('');

	// P&L inputs
	let direction = $state<Direction>('long');
	let pnlEntry = $state<number | ''>('');
	let pnlExit = $state<number | ''>('');
	let shares = $state<number | ''>('');
	let fees = $state<number | ''>('');

	// Risk/Reward inputs
	let rrEntry = $state<number | ''>('');
	let target = $state<number | ''>('');
	let rrStop = $state<number | ''>('');

	const sizeResult = $derived(
		positionSize({
			equity: Number(equity),
			riskMode,
			riskValue: Number(riskValue),
			entry: Number(sizeEntry),
			stop: Number(stop)
		})
	);
	const pnlResult = $derived(
		pnl({
			direction,
			entry: Number(pnlEntry),
			exit: Number(pnlExit),
			shares: Number(shares),
			fees: Number(fees)
		})
	);
	const rrResult = $derived(
		riskReward({ entry: Number(rrEntry), target: Number(target), stop: Number(rrStop) })
	);

	function onPick(r: ScreenerResult): void {
		pickedSymbol = r.symbol;
		if (typeof r.price === 'number' && r.price > 0) {
			sizeEntry = r.price;
			pnlEntry = r.price;
			rrEntry = r.price;
		}
	}

	function useEquity(): void {
		const v = portfolio.totalValue;
		if (typeof v === 'number' && v > 0) equity = v;
	}

	const currency = (n: number | null | undefined) =>
		n == null || !Number.isFinite(n)
			? '—'
			: n.toLocaleString(locale($lang), {
					style: 'currency',
					currency: 'USD',
					maximumFractionDigits: 2
				});
	const pct = (n: number | null | undefined) =>
		n == null || !Number.isFinite(n) ? '—' : `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
	const num = (n: number | null | undefined, d = 2) =>
		n == null || !Number.isFinite(n) ? '—' : n.toLocaleString(locale($lang), { maximumFractionDigits: d });
</script>
<svelte:head>
	<title>Position Calculator — ValphaSignet</title>
</svelte:head>
<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-semibold">Calculator</h1>
		<p class="text-sm text-muted-foreground">
			Position sizing, profit &amp; loss, and risk/reward — instant, client-side.
		</p>
	</div>

	<Card>
		<CardContent class="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
			<div class="flex-1">
				<Label class="mb-1.5 block text-xs text-muted-foreground">Prefill from a symbol (optional)</Label>
				<div class="max-w-sm">
					<SymbolSearch onselect={onPick} />
				</div>
			</div>
			<div class="flex flex-col gap-2 sm:items-end">
				<span class="text-xs text-muted-foreground">
					{#if pickedSymbol}Prefilling entry for <span class="font-semibold">{pickedSymbol}</span>{/if}
				</span>
				<Button
					type="button"
					variant="outline"
					size="sm"
					onclick={useEquity}
					disabled={!(portfolio.totalValue > 0)}
				>
					Use my portfolio{#if portfolio.totalValue > 0} ({currency(portfolio.totalValue)}){/if}
				</Button>
			</div>
		</CardContent>
	</Card>

	<Tabs value="size">
		<TabsList>
			<TabsTrigger value="size">Position Size</TabsTrigger>
			<TabsTrigger value="pnl">P&amp;L</TabsTrigger>
			<TabsTrigger value="rr">Risk / Reward</TabsTrigger>
		</TabsList>

		<!-- Position Size -->
		<TabsContent value="size">
			<div class="grid gap-4 md:grid-cols-2">
				<Card>
					<CardHeader>
						<CardTitle>Inputs</CardTitle>
						<CardDescription>Size by how much you're willing to lose.</CardDescription>
					</CardHeader>
					<CardContent class="flex flex-col gap-3">
						<div class="flex flex-col gap-1.5">
							<Label for="ps-equity">Account equity ($)</Label>
							<Input id="ps-equity" type="number" step="any" min="0" bind:value={equity} placeholder="0.00" />
						</div>
						<div class="flex flex-col gap-1.5">
							<Label>Risk per trade</Label>
							<div class="flex gap-2">
								<Button
									type="button"
									size="sm"
									variant={riskMode === 'percent' ? 'default' : 'outline'}
									onclick={() => (riskMode = 'percent')}>% of equity</Button
								>
								<Button
									type="button"
									size="sm"
									variant={riskMode === 'fixed' ? 'default' : 'outline'}
									onclick={() => (riskMode = 'fixed')}>Fixed $</Button
								>
							</div>
							<Input
								type="number"
								step="any"
								min="0"
								bind:value={riskValue}
								placeholder={riskMode === 'percent' ? '1 (i.e. 1%)' : '200'} />
						</div>
						<div class="grid grid-cols-2 gap-3">
							<div class="flex flex-col gap-1.5">
								<Label for="ps-entry">Entry price</Label>
								<Input id="ps-entry" type="number" step="any" min="0" bind:value={sizeEntry} placeholder="0.00" />
							</div>
							<div class="flex flex-col gap-1.5">
								<Label for="ps-stop">Stop loss</Label>
								<Input id="ps-stop" type="number" step="any" min="0" bind:value={stop} placeholder="0.00" />
							</div>
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Result</CardTitle>
						<CardDescription>Shares to hold for your defined risk.</CardDescription>
					</CardHeader>
					<CardContent class="flex flex-col gap-2">
						{@render stat('Shares', num(sizeResult?.shares, 4), true)}
						{@render stat('Amount at risk', currency(sizeResult?.riskAmount))}
						{@render stat('Position value', currency(sizeResult?.positionValue))}
						{@render stat('Equity at risk', pct(sizeResult?.equityAtRiskPct))}
						{@render stat('Risk per share', currency(sizeResult?.perShareRisk))}
					</CardContent>
				</Card>
			</div>
		</TabsContent>

		<!-- P&L -->
		<TabsContent value="pnl">
			<div class="grid gap-4 md:grid-cols-2">
				<Card>
					<CardHeader>
						<CardTitle>Inputs</CardTitle>
						<CardDescription>Project the outcome of a trade.</CardDescription>
					</CardHeader>
					<CardContent class="flex flex-col gap-3">
						<div class="flex flex-col gap-1.5">
							<Label>Direction</Label>
							<div class="flex gap-2">
								<Button
									type="button"
									size="sm"
									variant={direction === 'long' ? 'default' : 'outline'}
									onclick={() => (direction = 'long')}>Long</Button
								>
								<Button
									type="button"
									size="sm"
									variant={direction === 'short' ? 'default' : 'outline'}
									onclick={() => (direction = 'short')}>Short</Button
								>
							</div>
						</div>
						<div class="grid grid-cols-2 gap-3">
							<div class="flex flex-col gap-1.5">
								<Label for="pnl-entry">Entry</Label>
								<Input id="pnl-entry" type="number" step="any" min="0" bind:value={pnlEntry} placeholder="0.00" />
							</div>
							<div class="flex flex-col gap-1.5">
								<Label for="pnl-exit">Exit</Label>
								<Input id="pnl-exit" type="number" step="any" min="0" bind:value={pnlExit} placeholder="0.00" />
							</div>
						</div>
						<div class="grid grid-cols-2 gap-3">
							<div class="flex flex-col gap-1.5">
								<Label for="pnl-shares">Shares</Label>
								<Input id="pnl-shares" type="number" step="any" min="0" bind:value={shares} placeholder="0" />
							</div>
							<div class="flex flex-col gap-1.5">
								<Label for="pnl-fees">Fees (optional)</Label>
								<Input id="pnl-fees" type="number" step="any" min="0" bind:value={fees} placeholder="0.00" />
							</div>
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Result</CardTitle>
						<CardDescription>Gross and net return.</CardDescription>
					</CardHeader>
					<CardContent class="flex flex-col gap-2">
						{@render stat('Net P&L', currency(pnlResult?.net), true)}
						{@render stat('Net %', pct(pnlResult ? pnlResult.grossPct : null))}
						{@render stat('Gross $', currency(pnlResult?.gross))}
						{@render stat('Gross %', pct(pnlResult?.grossPct))}
					</CardContent>
				</Card>
			</div>
		</TabsContent>

		<!-- Risk / Reward -->
		<TabsContent value="rr">
			<div class="grid gap-4 md:grid-cols-2">
				<Card>
					<CardHeader>
						<CardTitle>Inputs</CardTitle>
						<CardDescription>Entry, target, and stop.</CardDescription>
					</CardHeader>
					<CardContent class="flex flex-col gap-3">
						<div class="flex flex-col gap-1.5">
							<Label for="rr-entry">Entry</Label>
							<Input id="rr-entry" type="number" step="any" min="0" bind:value={rrEntry} placeholder="0.00" />
						</div>
						<div class="grid grid-cols-2 gap-3">
							<div class="flex flex-col gap-1.5">
								<Label for="rr-target">Target</Label>
								<Input id="rr-target" type="number" step="any" min="0" bind:value={target} placeholder="0.00" />
							</div>
							<div class="flex flex-col gap-1.5">
								<Label for="rr-stop">Stop</Label>
								<Input id="rr-stop" type="number" step="any" min="0" bind:value={rrStop} placeholder="0.00" />
							</div>
						</div>
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>Result</CardTitle>
						<CardDescription>Reward relative to risk.</CardDescription>
					</CardHeader>
					<CardContent class="flex flex-col gap-2">
						{@render stat('R : R', rrResult ? `${num(rrResult.ratio, 2)} : 1` : '—', true)}
						{@render stat('Reward', currency(rrResult?.reward))}
						{@render stat('Risk', currency(rrResult?.risk))}
						{@render stat('To target', pct(rrResult?.toTargetPct))}
						{@render stat('To stop', pct(rrResult?.toStopPct))}
					</CardContent>
				</Card>
			</div>
		</TabsContent>
	</Tabs>

	{#snippet stat(label: string, value: string, emphasis = false)}
		<div class="flex items-center justify-between border-b border-border/40 py-1.5 last:border-0">
			<span class="text-sm text-muted-foreground">{label}</span>
			<span
				class="tabular-nums {emphasis ? 'text-lg font-semibold text-foreground' : 'text-sm font-medium'}"
			>
				{value}
			</span>
		</div>
	{/snippet}
</div>
