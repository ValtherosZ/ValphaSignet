<script lang="ts">
	import { PieChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';

	interface SectorDatum {
		sector: string;
		avgChangePercent: number;
	}

	let {
		sectors,
		height = 240,
		className = ''
	}: {
		sectors: SectorDatum[];
		height?: number;
		className?: string;
	} = $props();

	const GAIN = 'var(--chart-1)';
	const LOSS = 'var(--chart-5)';

	const slug = (s: string): string =>
		s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

	// One config entry per sector, in input order — colors are per-slice
	// (gain/loss), so the config keys are generated rather than static.
	const chartConfig = $derived.by(() => {
		const cfg: Record<string, { label: string; color: string }> = {};
		for (const s of sectors) {
			cfg[slug(s.sector)] = {
				label: s.sector,
				color: s.avgChangePercent >= 0 ? GAIN : LOSS
			};
		}
		return cfg satisfies Chart.ChartConfig;
	});

	// Arc size = |change| so a -3% sector doesn't dwarf a +3% one by magnitude
	// alone; the color carries the sign, the tooltip/legend carry the value.
	const donutData = $derived(
		sectors.map((s) => ({
			key: slug(s.sector),
			label: s.sector,
			value: Math.abs(s.avgChangePercent),
			signed: s.avgChangePercent,
			fill: s.avgChangePercent >= 0 ? GAIN : LOSS
		}))
	);

	const positiveCount = $derived(sectors.filter((s) => s.avgChangePercent >= 0).length);

	const fmt = (v: number): string => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
</script>

<div class="w-full {className}">
	{#if donutData.length === 0}
		<div class="flex items-center justify-center text-sm text-muted-foreground" style="min-height: {height}px">
			No sector data available.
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
				<span class="text-2xl font-semibold tabular-nums">{positiveCount}/{sectors.length}</span>
				<span class="text-xs text-muted-foreground">sectors ▲</span>
			</div>
		</div>

		<!-- Legend -->
		<div class="mt-4 grid grid-cols-2 gap-x-4 gap-y-1.5">
			{#each donutData as d (d.key)}
				<div class="flex items-center gap-2 text-xs">
					<span class="size-2.5 shrink-0 rounded-[2px]" style="background: {d.fill}"></span>
					<span class="truncate text-muted-foreground">{d.label}</span>
					<span class="ml-auto font-medium tabular-nums {d.signed >= 0 ? 'text-chart-1' : 'text-chart-5'}">
						{fmt(d.signed)}
					</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
