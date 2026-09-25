<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import ChartIntradayHour from '$lib/charts/ChartIntradayHour.svelte';
	import { RATING_COLORS } from '$lib/charts/palette';
	import { recommendationsQueryOptions } from '$lib/queries/recommendations';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import StockLogo from '$lib/components/StockLogo.svelte';

	interface Props {
		symbol: string;
		height?: number;
		className?: string;
	}

	let { symbol, height = 320, className = '' }: Props = $props();

	const query = createQuery(() => recommendationsQueryOptions(symbol));

	// AI take via OpenRouter (premium-gated BFF). The gate is server-side
	// (403), but firing it for free-tier users is a guaranteed failed request
	// AND console noise on every dashboard load — skip the fetch until the
	// subscription query confirms a paid tier.
	const subscription = useSubscription();
	const insightEnabled = $derived(
		subscription.data?.status === 'premium' || subscription.data?.status === 'investor'
	);
	const insightQuery = createQuery(() => ({
		queryKey: ['analyst-insight', symbol],
		queryFn: async (): Promise<{ insight: string | null }> => {
			const res = await fetch(`/api/analyst-insight?symbol=${encodeURIComponent(symbol)}`, { signal: AbortSignal.timeout(10_000) });
			if (!res.ok) return { insight: null };
			return res.json();
		},
		enabled: insightEnabled,
		staleTime: 24 * 60 * 60_000,
		retry: 0
	}));

	type BucketKey = 'strongBuy' | 'buy' | 'hold' | 'sell' | 'strongSell';

	const BUCKETS: { key: BucketKey; label: string; color: string }[] = [
		{ key: 'strongBuy', label: 'Strong Buy', color: RATING_COLORS[0] },
		{ key: 'buy', label: 'Buy', color: RATING_COLORS[1] },
		{ key: 'hold', label: 'Hold', color: RATING_COLORS[2] },
		{ key: 'sell', label: 'Sell', color: RATING_COLORS[3] },
		{ key: 'strongSell', label: 'Strong Sell', color: RATING_COLORS[4] }
	];

	const data = $derived(query.data);

	const consensus = $derived.by(() => {
		if (!data || data.total <= 0) return null;
		const score =
			(5 * data.strongBuy + 4 * data.buy + 3 * data.hold + 2 * data.sell + 1 * data.strongSell) /
			data.total;
		const label =
			score >= 4.5
				? 'Strong Buy'
				: score >= 3.5
					? 'Buy'
					: score >= 2.5
						? 'Hold'
						: score >= 1.5
							? 'Sell'
							: 'Strong Sell';
		return { score, label };
	});
</script>

<div class="w-full {className}">
	{#if query.isPending}
		<Skeleton class="w-full" style="height: {height}px" />
	{:else if query.isError}
		<div class="flex flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground" style="min-height: {height}px">
			<p>Couldn't load recommendations for {symbol}.</p>
			<button type="button" class="underline" onclick={() => query.refetch()}>Retry</button>
		</div>
	{:else if !data || data.total === 0}
		<div class="flex items-center justify-center text-center text-sm text-muted-foreground" style="min-height: {height}px">
			No analyst recommendations for {symbol}.
		</div>
	{:else}
		<!-- Header: consensus chip + meta (landing grammar) -->
		<div class="mb-3 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
			<p class="flex items-center gap-2.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
				<span class="flex shrink-0 items-center" aria-hidden="true">
					<StockLogo {symbol} size="sm" />
				</span>
				Consensus · {symbol}
			</p>
			<div class="flex items-center gap-4 text-xs text-muted-foreground">
				{#if consensus}
					<span class="font-medium text-foreground">{consensus.label} · {consensus.score.toFixed(1)}/5</span>
				{/if}
				<span>{data.total} analysts{data.period ? ` · ${data.period}` : ''}</span>
			</div>
		</div>

		<ChartIntradayHour {symbol} height={170} />

		<!-- AI take (OpenRouter, premium) -->
		{#if insightQuery.data?.insight}
			<div class="mt-3 rounded-lg border bg-muted/30 px-4 py-3">
				<p class="text-sm leading-relaxed">{insightQuery.data.insight}</p>
				<p class="mt-1.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
					AI take · OpenRouter · interpretive, not advice
				</p>
			</div>
		{/if}

		<!-- Rating rows (hex bars — pure HTML) -->
		<div class="mt-4 space-y-1.5">
			{#each BUCKETS as b (b.key)}
				{@const count = data[b.key]}
				{@const pct = data.total ? Math.round((count / data.total) * 100) : 0}
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 shrink-0 rounded-[2px]" style="background: {b.color}"></span>
					<span class="w-20 shrink-0 text-muted-foreground">{b.label}</span>
					<div class="h-2 flex-1 overflow-hidden rounded-full bg-muted">
						<div class="h-full rounded-full" style="width: {pct}%; background: {b.color}"></div>
					</div>
					<span class="w-16 shrink-0 text-right font-medium tabular-nums">
						{count} <span class="text-muted-foreground">({pct}%)</span>
					</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
