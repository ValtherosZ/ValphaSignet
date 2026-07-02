<script lang="ts">
	import { LineChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Alert, AlertTitle, AlertDescription } from '$lib/components/ui/alert';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { useLiveTrades } from '$lib/live/use-live-trades.svelte';
	import CheckCircle2 from '@lucide/svelte/icons/check-circle-2';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';

	interface Props {
		symbol: string;
		height?: number;
	}

	let { symbol, height = 280 }: Props = $props();

	const live = useLiveTrades(() => symbol);

	const chartConfig = {
		value: { label: 'Price', color: 'var(--chart-1)' }
	} satisfies Chart.ChartConfig;

	const chartData = $derived(
		live.points.map((p) => ({ time: new Date(p.time), value: p.price }))
	);

	const statusColor = $derived(
		live.status === 'open'
			? 'bg-emerald-500'
			: live.status === 'connecting'
				? 'bg-amber-500'
				: live.status === 'closed'
					? 'bg-red-500'
					: 'bg-muted-foreground/40'
	);
	const statusLabel = $derived(
		live.status === 'open'
			? 'Live'
			: live.status === 'connecting'
				? 'Connecting…'
				: live.status === 'closed'
					? 'Reconnecting…'
					: 'Idle'
	);

	// --- WS status Alert --------------------------------------------------
	let wsAlert = $state<{ variant: 'default' | 'destructive'; title: string; description: string } | null>(null);

	$effect(() => {
		const s = live.status;
		if (s === 'open') {
			wsAlert = { variant: 'default', title: 'Connected', description: 'Live price stream is active.' };
			const t = setTimeout(() => (wsAlert = null), 4000);
			return () => clearTimeout(t);
		}
		if (s === 'closed') {
			wsAlert = {
				variant: 'destructive',
				title: 'Connection lost',
				description: 'Reconnecting to live stream…'
			};
		} else {
			wsAlert = null;
		}
	});

	function fmtPrice(v: number | null): string {
		return v == null
			? '—'
			: '$' + v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
</script>

<div class="flex flex-col gap-3">
	<!-- WS status Alert -->
	{#if wsAlert}
		<Alert variant={wsAlert.variant}>
			{#if wsAlert.variant === 'destructive'}
				<AlertCircle />
			{:else}
				<CheckCircle2 />
			{/if}
			<AlertTitle>{wsAlert.title}</AlertTitle>
			<AlertDescription>{wsAlert.description}</AlertDescription>
		</Alert>
	{/if}

	<!-- Readout -->
	<div class="flex items-end justify-between gap-3">
		<div class="flex items-center gap-2">
			<span class="text-lg font-semibold tabular-nums">{fmtPrice(live.lastPrice)}</span>
			<span class="text-sm text-muted-foreground">{symbol.toUpperCase()}</span>
		</div>
		<span class="flex items-center gap-1.5 text-xs text-muted-foreground">
			<span
				class="size-2 rounded-full {statusColor} {live.status === 'connecting' ||
				live.status === 'closed'
					? 'animate-pulse'
					: ''}"
			></span>
			{statusLabel}
		</span>
	</div>

	<!-- Chart -->
	{#if live.points.length < 2}
		<div
			class="flex items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground"
			style="height: {height}px"
		>
			{#if live.status === 'idle'}
				Waiting for a symbol…
			{:else if live.status === 'connecting'}
				<Skeleton class="w-full" style="height: {height}px" />
			{:else if live.status === 'open'}
				Connected — waiting for trades (US market hours only).
			{:else}
				Connection lost. Reconnecting…
			{/if}
		</div>
	{:else}
		<Chart.Container config={chartConfig} class="aspect-auto w-full" style="height: {height}px">
			<LineChart
				data={chartData}
				x="time"
				y="value"
				series={[{ key: 'value', label: 'Price', color: 'var(--color-value)' }]}
			>
				{#snippet tooltip()}
					<Chart.Tooltip />
				{/snippet}
			</LineChart>
		</Chart.Container>
	{/if}
</div>
