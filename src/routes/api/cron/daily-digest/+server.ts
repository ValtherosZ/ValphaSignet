import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';
import { createNotification } from '@/lib/db/alert-rules';

const CRON_SECRET = process.env.CRON_SECRET;

function unauthorized() {
	return new Response(' unauthorized', { status: 401 });
}

/**
 * Daily Movers Digest — runs end-of-day (US close). For every user with open
 * positions, computes the day's biggest gainer + biggest loser + count of
 * holdings that moved >5%, then writes ONE in-app notification summarizing it.
 *
 * Deduped: skips a user who already has a daily_digest notification created
 * today, so a re-run (or manual trigger) doesn't double-post.
 */
export const GET: RequestHandler = async ({ request }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const start = Date.now();

	// 1. All users with open positions (distinct user_ids from assets).
	const { data: userRows, error: userErr } = await supabaseAdmin
		.from('assets')
		.select('user_id, symbol')
		.eq('is_active', true);
	if (userErr) {
		return Response.json({ ok: false, error: userErr.message }, { status: 500 });
	}

	// user_id → set of symbols
	const byUser = new Map<string, Set<string>>();
	for (const r of userRows ?? []) {
		if (!r.user_id || !r.symbol) continue;
		if (!byUser.has(r.user_id)) byUser.set(r.user_id, new Set());
		byUser.get(r.user_id)!.add(r.symbol.toUpperCase());
	}

	if (byUser.size === 0) {
		return Response.json({ ok: true, users: 0, digests: 0, ms: Date.now() - start });
	}

	// 2. Batch-fetch quotes for ALL symbols across users (one gateway call).
	const allSymbols = [...new Set([...byUser.values()].flatMap((s) => [...s]))];
	const batch = await getWorkerQuotes(allSymbols).catch(() => null);
	const quotes = batch ? workerBatchToFlat(batch) : {};

	// 3. Per-user digest.
	const todayPrefix = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
	let digests = 0;
	let skipped = 0;
	const errors: string[] = [];

	for (const [userId, symbols] of byUser) {
		try {
			// Dedupe: skip if a daily_digest from today already exists for this user.
			const { count } = await supabaseAdmin
				.from('notifications')
				.select('id', { count: 'exact', head: true })
				.eq('user_id', userId)
				.eq('type', 'daily_digest')
				.gte('created_at', todayPrefix);
			if ((count ?? 0) > 0) {
				skipped++;
				continue;
			}

			// Build per-symbol % change list.
			const movers: { symbol: string; changePercent: number }[] = [];
			for (const sym of symbols) {
				const q = quotes[sym];
				if (q && typeof q.changePercent === 'number') {
					movers.push({ symbol: sym, changePercent: q.changePercent });
				}
			}

			if (movers.length === 0) {
				skipped++;
				continue;
			}

			movers.sort((a, b) => b.changePercent - a.changePercent);
			const top = movers[0];
			const bottom = movers[movers.length - 1];
			const bigMovers = movers.filter((m) => Math.abs(m.changePercent) >= 5);

			// Compose a compact summary line.
			const parts: string[] = [];
			parts.push(`${top.symbol} ${top.changePercent >= 0 ? '+' : ''}${top.changePercent.toFixed(1)}%`);
			if (bottom.symbol !== top.symbol) {
				parts.push(`${bottom.symbol} ${bottom.changePercent >= 0 ? '+' : ''}${bottom.changePercent.toFixed(1)}%`);
			}
			if (bigMovers.length > 0) {
				parts.push(`${bigMovers.length} moved >5%`);
			}
			const message = parts.join(' • ');

			// Severity reflects net direction of the top mover (cosmetic).
			const severity = top.changePercent >= 0 ? 'info' : 'warning';

			await createNotification(
				{
					symbol: top.symbol,
					title: "Today's Movers",
					message,
					metric: 'change_percent',
					current_value: top.changePercent,
					type: 'daily_digest',
					severity,
					action_url: '/analytics'
				},
				userId
			);
			digests++;
		} catch (err) {
			errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
		}
	}

	const ms = Date.now() - start;
	console.log(
		`[cron/daily-digest] users: ${byUser.size} | digests: ${digests} | skipped: ${skipped} | errors: ${errors.length} | ${ms}ms`
	);

	return Response.json({ ok: true, users: byUser.size, digests, skipped, errors, ms });
};
