<script lang="ts">
	import { LineChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import type { LinePoint } from '$lib/queries/history';

	interface Props {
		data: LinePoint[];
		height?: number;
		color?: string;
		label?: string;
		className?: string;
	}

	let {
		data,
		height = 300,
		color = 'var(--chart-1)',
		label = 'Price',
		className = ''
	}: Props = $props();

	const chartData = $derived(
		(data ?? [])
			.filter((d) => d && d.time != null && Number.isFinite(d.value))
			.map((d) => ({ time: new Date(d.time), value: d.value }))
	);

	const chartConfig = $derived({
		value: { label, color }
	} satisfies Chart.ChartConfig);
</script>

<Chart.Container config={chartConfig} class="aspect-auto w-full {className}" style="height: {height}px">
	{#if chartData.length >= 2}
		<LineChart
			data={chartData}
			x="time"
			y="value"
			series={[{ key: 'value', label: chartConfig.value.label, color: chartConfig.value.color }]}
		>
			{#snippet tooltip()}
				<Chart.Tooltip />
			{/snippet}
		</LineChart>
	{/if}
</Chart.Container>
