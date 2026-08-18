import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';

/**
 * GET /api/equity
 * Minimal-column historical series for the analytics equity curve + the
 * account-growth chart. Returns ALL closed trades + balance entries (cap
 * 10k each). Trade columns cover both `buildEquitySeries` / analytics
 * metrics (closed_at, pnl, symbol) AND the Closed-Trades table on
 * /analytics (entry/exit/qty/pnl%) — keep in sync with
 * `getEquitySeries` in gateway/src/lib/supabase-rest.ts.
 *
 * Replaces the capped `portfolio.closedTrades(50)` + `balance_entries(100)`
 * sources that truncated long-term analytics/growth-chart history.
 */
export const GET: RequestHandler = async (event) => {
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { supabaseAdmin } = await import('@/lib/db/supabase-client');
	const [tradesRes, entriesRes] = await Promise.all([
		supabaseAdmin
			.from('closed_trades')
			.select('closed_at,pnl,symbol,entry_price,exit_price,quantity,pnl_percent')
			.eq('user_id', userId)
			.order('closed_at', { ascending: true })
			.limit(10_000),
		supabaseAdmin
			.from('balance_entries')
			.select('date,type,amount')
			.eq('user_id', userId)
			.order('date', { ascending: true })
			.limit(10_000)
	]);

	return Response.json({
		trades: tradesRes.data ?? [],
		entries: entriesRes.data ?? []
	});
};
