<script lang="ts">
	import { BarChart } from 'layerchart';
	import * as Chart from '$lib/components/ui/chart';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';

	const chartConfig = {
		change: { label: 'Today %', color: 'var(--chart-1)' },
		gain: { label: 'Gainer', color: 'var(--chart-2)' },
		loss: { label: 'Loser', color: 'var(--chart-4)' }
	} satisfies Chart.ChartConfig;

	const points = [
		{ symbol: 'NVDA', change: 3.4 },
		{ symbol: 'AAPL', change: 1.8 },
		{ symbol: 'MSFT', change: 0.9 },
		{ symbol: 'GOOGL', change: -0.3 },
		{ symbol: 'TSLA', change: -2.1 },
		{ symbol: 'META', change: -3.5 }
	];
</script>

<div class="p-8">
	<h1 class="mb-4 text-2xl font-bold">BarChart render test (static data)</h1>
	<Card>
		<CardHeader><CardTitle>Test</CardTitle></CardHeader>
		<CardContent>
			<Chart.Container config={chartConfig} class="aspect-auto h-[300px] w-full">
				<BarChart
					data={points}
					y="symbol"
					series={[{ key: 'change', color: 'var(--chart-1)' }]}
					orientation="horizontal"
					bandPadding={0.35}
				>
					{#snippet tooltip()}
						<Chart.Tooltip />
					{/snippet}
				</BarChart>
			</Chart.Container>
		</CardContent>
	</Card>
</div>
