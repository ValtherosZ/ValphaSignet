<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { historyQueryOptions, candlesToLine, candlesToVolume } from '$lib/queries/history';
	import LightweightChart from './LightweightChart.svelte';
	import ShadcnLineChart from './ShadcnLineChart.svelte';
	import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';

	interface Props {
		symbol: string;
		range?: string;
		height?: number;
		className?: string;
		showVolume?: boolean;
		title?: string;
		description?: string;
	}

	let {
		symbol,
		range = '1y',
		height = 300,
		className = '',
		showVolume = true,
		title,
		description
	}: Props = $props();

	const query = createQuery(() => historyQueryOptions(symbol, range));

	const lineData = $derived(query.data ? candlesToLine(query.data) : []);
	const volumeData = $derived(
		query.data
			? candlesToVolume(query.data, 'rgba(16,185,129,0.5)', 'rgba(148,163,184,0.5)')
			: []
	);
</script>

<Card class={className}>
	{#if title}
		<CardHeader>
			<CardTitle>{title}</CardTitle>
			{#if description}
				<CardDescription>{description}</CardDescription>
			{/if}
		</CardHeader>
	{/if}
	<CardContent>
	{#if query.isPending}
		<Skeleton class="w-full" style="height: {height}px" />
	{:else if query.isError || !lineData.length}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="height: {height}px"
		>
			No data available
		</div>
	{:else if lineData.length < 2}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="height: {height}px"
		>
			Not enough data to chart
		</div>
	{:else}
			<ShadcnLineChart data={lineData} {height} label={symbol} />
			{#if showVolume}
				<LightweightChart
					type="histogram"
					data={volumeData}
					height={100}
					color="rgba(148,163,184,0.3)"
					className="mt-2"
				/>
			{/if}
		{/if}
	</CardContent>
</Card>
