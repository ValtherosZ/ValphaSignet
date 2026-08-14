/**
 * Shared mock market dataset for the landing page.
 *
 * Single source of truth consolidating the mock literals that were previously
 * scattered across landing components (ticker items in +page.svelte, NVDA
 * $207.37 in LandingLineAlert / LandingNotificationShowcase, movers in
 * LandingAIBriefing, holdings in LandingHeroPreview).
 *
 * All values are illustrative marketing data — no live API calls.
 */
export interface MockMarketRow {
	symbol: string;
	name: string;
	price: number;
	change: number;
	volume: number;
	sector: string;
}

export const mockMarket: MockMarketRow[] = [
	{ symbol: 'NVDA', name: 'NVIDIA Corp.', price: 207.37, change: -2.21, volume: 412_000_000, sector: 'Semiconductors' },
	{ symbol: 'AAPL', name: 'Apple Inc.', price: 274.32, change: 1.24, volume: 51_200_000, sector: 'Consumer Tech' },
	{ symbol: 'TSLA', name: 'Tesla, Inc.', price: 406.08, change: -0.92, volume: 84_600_000, sector: 'Automotive' },
	{ symbol: 'KTOS', name: 'Kratos Defense', price: 28.14, change: 4.28, volume: 6_100_000, sector: 'Defense' },
	{ symbol: 'AVGO', name: 'Broadcom Inc.', price: 364.51, change: -1.96, volume: 23_800_000, sector: 'Semiconductors' },
	{ symbol: 'BA', name: 'Boeing Co.', price: 219.65, change: -0.43, volume: 7_400_000, sector: 'Aerospace' },
	{ symbol: 'GOOGL', name: 'Alphabet Inc.', price: 192.18, change: -0.7, volume: 27_100_000, sector: 'Internet' },
	{ symbol: 'AMZN', name: 'Amazon.com, Inc.', price: 231.42, change: -0.92, volume: 32_500_000, sector: 'E-commerce' },
	{ symbol: 'BTC', name: 'Bitcoin / USD', price: 118_412.0, change: -1.79, volume: 1_240_000_000, sector: 'Crypto' },
	{ symbol: 'META', name: 'Meta Platforms', price: 722.89, change: 0.34, volume: 14_900_000, sector: 'Internet' },
];

/** Ticker feed derived from the same source (keeps Marquee + table in sync). */
export const tickerItems = mockMarket.map(({ symbol, change }) => ({ symbol, change }));
