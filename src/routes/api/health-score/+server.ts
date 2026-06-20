import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const { getLatestFundamentals } = await import('@/lib/db/market-data');
	const { getMultiSparklines } = await import('@/lib/db/market-data');
	const { getActiveAssets } = await import('@/lib/db/assets');
	const { calculatePortfolioHealth } = await import('@/lib/indicators/health-score');

	const assets = await getActiveAssets(userId);
	const symbols = assets.map((a) => a.symbol);

	const [fundamentalsMap, priceHistoriesMap] = await Promise.all([
		getLatestFundamentals(symbols),
		getMultiSparklines(symbols, 72),
	]);

	const health = calculatePortfolioHealth(fundamentalsMap, priceHistoriesMap);
	return Response.json(health);
};
