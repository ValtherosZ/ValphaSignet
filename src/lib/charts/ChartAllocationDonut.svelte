<script lang="ts">
	import { PieChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';

	interface AllocationSlice {
		label: string;
		weight: number;
	}

	let {
		slices,
		centerValue = '',
		centerLabel = '',
		height = 240,
		className = ''
	}: {
		slices: AllocationSlice[];
		centerValue?: string;
		centerLabel?: string;
		height?: number;
		className?: string;
	} = $props();

	const slug = (s: string): string =>
		s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

	// One config entry per slice, in input order — slice colors follow the
	// chart-N palette by position, same convention as ChartSectorDonut.
	const chartConfig = $derived.by(() => {
		const cfg: Record<string, { label: string; color: string }> = {};
		slices.forEach((s, i) => {
			cfg[slug(s.label)] = {
				label: s.label,
				color: `var(--chart-${(i % 5) + 1})`
			};
		});
		return cfg satisfies Chart.ChartConfig;
	});

	const donutData = $derived(
		slices.map((s, i) => ({
			key: slug(s.label),
			label: s.label,
			value: s.weight,
			fill: `var(--chart-${(i % 5) + 1})`
		}))
	);

	const fmt = (v: number): string => `${v.toFixed(1)}%`;
</script>

<div class="w-full {className}">
	{#if donutData.length === 0}
		<div
			class="flex items-center justify-center text-sm text-muted-foreground"
			style="min-height: {height}px"
		>
			No allocation data available.
		</div>
	{:else}
		<div class="relative" style="height: {height}px">
			<Chart.Container config={chartConfig} class="h-full w-full">
				<PieChart
					data={donutData}
					key="key"
					label="label"
					value="value"
					c="fill"
					innerRadius={0.62}
					padAngle={0.015}
					cornerRadius={4}
				>
					{#snippet tooltip()}
						<Chart.Tooltip />
					{/snippet}
				</PieChart>
			</Chart.Container>
			<div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
				<span class="text-2xl font-semibold tabular-nums">{centerValue}</span>
				<span class="text-xs text-muted-foreground">{centerLabel}</span>
			</div>
		</div>

		<!-- Legend -->
		<div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3">
			{#each donutData as d (d.key)}
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 shrink-0 rounded-[2px]" style="background: {d.fill}"></span>
					<span class="truncate text-muted-foreground">{d.label}</span>
					<span class="ml-auto font-medium tabular-nums">{fmt(d.value)}</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
