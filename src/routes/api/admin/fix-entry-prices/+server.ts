// @ts-nocheck — supabase-js v2 type inference workaround
import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';

/**
 * One-time admin fix: sets realistic entry prices for existing positions
 * whose average_cost equals the current market price (from the old
 * NewTradeDialog auto-fill bug).
 *
 * For each active position, fetches the price from ~30 days ago in the
 * price_history table. If no history exists, falls back to 90% of the
 * current price (simulating a ~10% gain since purchase).
 *
 * Auth: requires a signed-in user (updates only their own positions).
 */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

	const { getActiveAssets } = await import('@/lib/db/assets');
	const positions = await getActiveAssets(userId);

	if (positions.length === 0) {
		return Response.json({ ok: true, message: 'No positions to fix', fixed: 0 });
	}

	const symbols = positions.map((p) => p.symbol);
	const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();

	const results: Array<{ symbol: string; oldCost: number; newCost: number; source: string }> = [];

	for (const pos of positions) {
		const oldCost = pos.average_cost;

		let newCost: number | null = null;
		let source = '';

		const { data: histRow } = await supabaseAdmin
			.from('price_history')
			.select('price, recorded_at')
			.eq('symbol', pos.symbol)
			.gte('recorded_at', thirtyDaysAgo)
			.order('recorded_at', { ascending: true })
			.limit(1)
			.maybeSingle();

		if (histRow && typeof histRow.price === 'number' && histRow.price > 0) {
			newCost = Math.round(histRow.price * 10000) / 10000;
			source = `price_history (${histRow.recorded_at?.slice(0, 10)})`;
		}

		if (newCost === null) {
			const quotes = await getWorkerQuotes([pos.symbol]);
			const flat = quotes ? workerBatchToFlat(quotes) : {};
			const q = flat[pos.symbol];
			if (q?.price && q.price > 0) {
				newCost = Math.round(q.price * 0.9 * 10000) / 10000;
				source = '90% of current price (fallback)';
			}
		}

		if (newCost !== null && Math.abs(newCost - oldCost) > 0.01) {
			await supabaseAdmin
				.from('assets')
				.update({ average_cost: newCost })
				.eq('id', pos.id)
				.eq('user_id', userId);

			const oldCostBasis = oldCost * pos.quantity;
			const newCostBasis = newCost * pos.quantity;
			const cashDelta = oldCostBasis - newCostBasis;
			if (Math.abs(cashDelta) > 0.01) {
				const { updateCashBalance } = await import('@/lib/db/assets');
				await updateCashBalance(cashDelta, userId);
			}

			results.push({ symbol: pos.symbol, oldCost, newCost, source });
		}
	}

	return Response.json({
		ok: true,
		fixed: results.length,
		results,
	});
};
