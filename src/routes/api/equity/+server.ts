import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';
import { buildEquitySeries } from '$lib/charts/equity-series';

/**
 * GET /api/equity — ANALYTICS DIGEST (PERF-2: O(trades) → O(days + 500)).
 *
 * The server (which has the rows in memory) computes the daily forward-filled
 * equity series via the pure `buildEquitySeries` and returns:
 *   - series:      one point per day (deposits + realizedPnl) — the ONLY thing
 *                  every chart consumes
 *   - trades:      latest 500 closed trades (table browsing, per-trade
 *                  sparklines, exports)
 *   - totalTrades: true count, so UIs can label "X of N" when capped
 * Trade-stats for ranges older than the 500-trade window are approximate;
 * everything else (returns, drawdown, Sharpe, CAGR, curve) stays exact.
 *
 * The series reads EVERY trade and ledger row, oldest first, in pages. The
 * reads used to stop at one newest-first page of 10,000: a longer history had
 * its oldest P&L silently missing from the curve, and `totalTrades` reported
 * the cap rather than the count.
 */
const PAGE = 1000;

type Row = Record<string, unknown>;

/** Every row of a user-keyed table in a stable order, paged past PostgREST's max-rows setting. */
async function readAllRows(
	db: unknown,
	table: 'closed_trades' | 'balance_entries',
	select: string,
	order: Array<[column: string, ascending: boolean]>,
	userId: string
): Promise<Row[]> {
	const all: Row[] = [];
	for (let from = 0; ; from += PAGE) {
		// Untyped chain: the two tables have different row types and only
		// generic rows are needed here (same `as any` the wallet writes use).
		let query: any = (db as any).from(table).select(select).eq('user_id', userId);
		for (const [column, ascending] of order) query = query.order(column, { ascending });
		const { data, error } = await query.range(from, from + PAGE - 1);
		if (error) throw error;
		const rows = (data ?? []) as Row[];
		all.push(...rows);
		// A short page is the last one.
		if (rows.length < PAGE) break;
	}
	return all;
}

export const GET: RequestHandler = async (event) => {
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { supabaseAdmin } = await import('@/lib/db/supabase-client');
	let tradesAsc: Row[];
	let entries: Row[];
	try {
		// Oldest first, by (closed_at, id) so pages cannot skip or repeat a row.
		[tradesAsc, entries] = await Promise.all([
			readAllRows(
				supabaseAdmin,
				'closed_trades',
				'closed_at,pnl,symbol,entry_price,exit_price,quantity,pnl_percent',
				[
					['closed_at', true],
					['id', true]
				],
				userId
			),
			readAllRows(supabaseAdmin, 'balance_entries', 'date,type,amount', [['date', true]], userId)
		]);
	} catch (e) {
		// Errors were silently swallowed: a DB outage returned 200 with empty data
		// and /analytics rendered the "No performance history yet" onboarding CTA
		// instead of an error state. 502 lets the client's error branch surface.
		console.error('[api/equity] read failed:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'equity_unavailable' }, { status: 502 });
	}

	// buildEquitySeries expects chronological events.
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
			trades: tradesAsc.slice(-500).reverse(),
			totalTrades: tradesAsc.length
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
