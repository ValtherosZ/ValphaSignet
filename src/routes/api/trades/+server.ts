import type { RequestHandler } from '@sveltejs/kit';

/**
 * GET /api/trades?symbol=AAPL
 * Returns the signed-in user's active positions and closed trades for a single
 * symbol, used to render trade markers on the stock-detail chart.
 */
export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const symbol = event.url.searchParams.get('symbol')?.trim().toUpperCase();
	if (!symbol) return Response.json({ error: 'symbol is required' }, { status: 400 });

	const { getActiveAssets, getClosedTrades } = await import('@/lib/db/assets');
	const [allPositions, allClosedTrades] = await Promise.all([
		getActiveAssets(userId).catch(() => []),
		// Wider net than the portfolio endpoint so per-symbol history is populated.
		getClosedTrades(200, userId).catch(() => [])
	]);

	const positions = allPositions.filter((p) => p.symbol.toUpperCase() === symbol);
	const closedTrades = allClosedTrades.filter((t) => t.symbol.toUpperCase() === symbol);

	return Response.json({ positions, closedTrades });
};
