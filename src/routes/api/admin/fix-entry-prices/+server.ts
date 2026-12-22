// @ts-nocheck — supabase-js v2 type inference workaround
import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { supabaseAdmin } from '@/lib/db/supabase-client';

/**
 * One-time admin fix: sets realistic entry prices for existing positions
 * whose average_cost equals the current market price (from the old
 * NewTradeDialog auto-fill bug).
 *
 * Strategy:
 * 1. Try price_history table for 30-day-old price
 * 2. Fallback: set to 85% of the stored average_cost (simulating ~15% gain)
 *
 * Auth: ADMIN_USER_IDS only. The fallback fabricates a cost basis and moves
 * cash to match, so this must never be an endpoint any signed-in user can
 * fire on their own account (nothing in the app calls it).
 */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const admins = (env.ADMIN_USER_IDS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	if (!admins.includes(userId)) return Response.json({ error: 'forbidden' }, { status: 403 });

	const { getActiveAssets } = await import('@/lib/db/assets');
	const positions = await getActiveAssets(userId);

	if (positions.length === 0) {
		return Response.json({ ok: true, message: 'No positions to fix', fixed: 0 });
	}

	const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();
	const results: Array<{ symbol: string; oldCost: number; newCost: number; source: string }> = [];

	for (const pos of positions) {
		const oldCost = pos.average_cost;
		let newCost: number | null = null;
		let source = '';

		// 1. Try historical price from price_history table.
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

		// 2. Fallback: 85% of stored cost (was set to current price by old auto-fill).
		if (newCost === null && oldCost > 0) {
			newCost = Math.round(oldCost * 0.85 * 10000) / 10000;
			source = '85% of stored cost (simulated entry)';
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

	return Response.json({ ok: true, fixed: results.length, results });
};
