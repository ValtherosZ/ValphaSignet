<script lang="ts">
	import PriceHistoryChart from '$lib/charts/PriceHistoryChart.svelte';
</script>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-semibold">Dashboard</h1>
		<p class="text-sm text-muted-foreground">Portfolio overview</p>
	</div>

	<PriceHistoryChart
		symbol="SPY"
		range="1y"
		height={320}
		showVolume={false}
		title="SPY — S&P 500 ETF"
		description="1 Year"
	/>
</div>
