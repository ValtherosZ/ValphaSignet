<script lang="ts">
	import ChartWatchlistBars from '$lib/charts/ChartWatchlistBars.svelte';
	import type { Quote } from '$lib/queries/portfolio.svelte';

	const symbols = ['NVDA', 'AAPL', 'MSFT', 'GOOGL', 'TSLA', 'META'];
	const quotes: Record<string, Quote> = {
		NVDA: { symbol: 'NVDA', price: 880, change: 29, changePercent: 3.4, high: 890, low: 855, open: 855, previousClose: 851 },
		AAPL: { symbol: 'AAPL', price: 190, change: 3.4, changePercent: 1.8, high: 192, low: 186, open: 186, previousClose: 186.6 },
		MSFT: { symbol: 'MSFT', price: 420, change: 3.8, changePercent: 0.9, high: 422, low: 416, open: 416, previousClose: 416.2 },
		GOOGL: { symbol: 'GOOGL', price: 155, change: -0.5, changePercent: -0.3, high: 156, low: 154, open: 156, previousClose: 155.5 },
		TSLA: { symbol: 'TSLA', price: 175, change: -3.8, changePercent: -2.1, high: 180, low: 174, open: 180, previousClose: 178.8 },
		META: { symbol: 'META', price: 490, change: -17.8, changePercent: -3.5, high: 510, low: 488, open: 510, previousClose: 507.8 }
	};
</script>

<div class="p-8">
	<h1 class="mb-4 text-2xl font-bold">ChartWatchlistBars component test (mock quotes)</h1>
	<ChartWatchlistBars {symbols} {quotes} loading={false} />
</div>
