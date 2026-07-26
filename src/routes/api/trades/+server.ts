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

	const { supabaseAdmin } = await import('@/lib/db/supabase-client');
	const [positionsRes, closedTradesRes] = await Promise.all([
		supabaseAdmin
			.from('assets')
			.select('id,symbol,name,quantity,average_cost,strategy_id,stop_loss,take_profit,created_at')
			.eq('user_id', userId)
			.eq('symbol', symbol)
			.eq('is_active', true)
			.order('created_at', { ascending: false }),
		supabaseAdmin
			.from('closed_trades')
			.select('id,symbol,entry_price,exit_price,quantity,pnl,pnl_percent,closed_at,strategy_id')
			.eq('user_id', userId)
			.eq('symbol', symbol)
			.order('closed_at', { ascending: false })
			.limit(200)
	]);

	return Response.json({
		positions: positionsRes.data ?? [],
		closedTrades: closedTradesRes.data ?? []
	});
};
