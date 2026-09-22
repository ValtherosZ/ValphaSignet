import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';
import { createNotification } from '@/lib/db/alert-rules';
import { env } from '$env/dynamic/private';

const CRON_SECRET = env.CRON_SECRET;
const MOVE_THRESHOLD_PCT = 2; // |changePercent| >= 2% triggers a big-move alert

function unauthorized() {
	return Response.json({ error: 'forbidden' }, { status: 403 });
}

/**
 * Big-Move detector — runs every 15 min during US market hours. For every user
 * with tracked symbols (watchlist + open positions), fetches quotes, detects
 * stocks that moved >= MOVE_THRESHOLD_PCT today, and creates a per-symbol
 * notification. Deduped per user+symbol+day so the same move doesn't re-alert.
 */
export const GET: RequestHandler = async ({ request }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const start = Date.now();

	// 1. Gather all users + their tracked symbols (watchlist + open positions).
	const { data: watchlistRows } = await supabaseAdmin
		.from('watchlist')
		.select('user_id, symbol');
	const { data: positionRows } = await supabaseAdmin
		.from('assets')
		.select('user_id, symbol')
		.eq('is_active', true);

	const byUser = new Map<string, Set<string>>();
	for (const r of [...(watchlistRows ?? []), ...(positionRows ?? [])] as Array<{ user_id: string; symbol: string }>) {
		if (!r.user_id || !r.symbol) continue;
		if (!byUser.has(r.user_id)) byUser.set(r.user_id, new Set());
		byUser.get(r.user_id)!.add(r.symbol.toUpperCase());
	}

	if (byUser.size === 0) {
		return Response.json({ ok: true, users: 0, alerts: 0, ms: Date.now() - start });
	}

	// 2. Batch-fetch quotes for ALL symbols across users.
	const allSymbols = [...new Set([...byUser.values()].flatMap((s) => [...s]))];
	const batch = await getWorkerQuotes(allSymbols).catch(() => null);
	const quotes = batch ? workerBatchToFlat(batch) : {};

	// 3. Per-user big-move detection.
	const todayPrefix = new Date().toISOString().slice(0, 10);
	let alerts = 0;
	let skipped = 0;

	for (const [userId, symbols] of byUser) {
		for (const sym of symbols) {
			const q = quotes[sym];
			if (!q || typeof q.changePercent !== 'number') continue;
			if (Math.abs(q.changePercent) < MOVE_THRESHOLD_PCT) continue;

			// Dedupe: skip if a big_move for this user+symbol already exists today.
			const { count } = await supabaseAdmin
				.from('notifications')
				.select('id', { count: 'exact', head: true })
				.eq('user_id', userId)
				.eq('type', 'big_move')
				.eq('symbol', sym)
				.gte('created_at', todayPrefix);
			if ((count ?? 0) > 0) {
				skipped++;
				continue;
			}

			const pct = q.changePercent;
			const isGain = pct >= 0;
			const direction = isGain ? 'surged' : 'dropped';
			const emoji = isGain ? '+' : '';

			await createNotification(
				{
					symbol: sym,
					title: `${sym} ${emoji}${pct.toFixed(1)}%`,
					message: `${sym} ${direction} ${emoji}${pct.toFixed(1)}% today. Current price: $${q.price?.toFixed(2) ?? '—'}.`,
					metric: 'change_percent',
					current_value: pct,
					type: 'big_move',
					severity: isGain ? 'info' : 'warning',
					action_url: `/stock/${sym}`
				},
				userId
			);
			alerts++;
		}
	}

	const ms = Date.now() - start;

	return Response.json({ ok: true, users: byUser.size, symbols: allSymbols.length, alerts, skipped, ms });
};
