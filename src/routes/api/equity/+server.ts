import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';
import { buildEquitySeries } from '$lib/charts/equity-series';

/**
 * GET /api/equity — ANALYTICS DIGEST (PERF-2: O(trades) → O(days + 500)).
 *
 * Previously shipped ALL closed trades + balance entries (cap 10k each) and
 * left the client to fold them into a curve — a payload that grows linearly
 * with trading history. Now the server (which already has the rows in memory)
 * computes the daily forward-filled equity series via the same pure
 * `buildEquitySeries` the client used, and returns:
 *   - series:      one point per day (deposits + realizedPnl) — the ONLY thing
 *                  every chart consumes
 *   - trades:      latest 500 closed trades (table browsing, per-trade
 *                  sparklines, exports)
 *   - totalTrades: true count, so UIs can label "X of N" when capped
 * Trade-stats for ranges older than the 500-trade window are approximate;
 * everything else (returns, drawdown, Sharpe, CAGR, curve) stays exact.
 *
 * Supabase selects stay in sync with getEquitySeries in
 * gateway/src/lib/supabase-rest.ts (legacy full-shape endpoint, kept for API
 * compatibility).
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
			.order('closed_at', { ascending: false })
			.limit(10_000),
		supabaseAdmin
			.from('balance_entries')
			.select('date,type,amount')
			.eq('user_id', userId)
			.order('date', { ascending: true })
			.limit(10_000)
	]);

	// Errors were silently swallowed: a DB outage returned 200 with empty data
	// and /analytics rendered the "No performance history yet" onboarding CTA
	// instead of an error state. 502 lets the client's error branch surface.
	if (tradesRes.error || entriesRes.error) {
		console.error(
			'[api/equity] read failed:',
			tradesRes.error?.message ?? '',
			entriesRes.error?.message ?? ''
		);
		return Response.json({ error: 'equity_unavailable' }, { status: 502 });
	}

	const tradesAll = (tradesRes.data ?? []) as Record<string, unknown>[];
	const entries = (entriesRes.data ?? []) as Record<string, unknown>[];

	// buildEquitySeries expects chronological events.
	const tradesAsc = [...tradesAll].reverse();
	const series = buildEquitySeries(
		entries as Parameters<typeof buildEquitySeries>[0],
		tradesAsc as Parameters<typeof buildEquitySeries>[1]
	);

	return Response.json(
		{
			series: series.map((p) => ({
				date: p.date.toISOString(),
				deposits: p.deposits,
				realizedPnl: p.realizedPnl
			})),
			trades: tradesAll.slice(0, 500),
			totalTrades: tradesAll.length
		},
		{
			// no-store (was private, max-age=60): the browser HTTP cache served
			// the PRE-RESET digest for up to 60s after Reset Data invalidated
			// the query cache (deleted trades stayed visible). In-session reuse
			// is already covered by TanStack staleTime — HTTP caching here only
			// added that staleness class.
			headers: { 'Cache-Control': 'private, no-store' }
		}
	);
};
