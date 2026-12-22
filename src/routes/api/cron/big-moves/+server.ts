import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';
import { claimBigMoves, createNotifications } from '@/lib/db/alert-rules';
import { env } from '$env/dynamic/private';

const CRON_SECRET = env.CRON_SECRET;
const MOVE_THRESHOLD_PCT = 2; // |changePercent| >= 2% triggers a big-move alert

function unauthorized() {
	return Response.json({ error: 'forbidden' }, { status: 403 });
}

/**
 * Big-Move detector — runs once daily at 16:30 UTC on weekdays (see
 * vercel.json) during US market hours. For every user with tracked symbols
 * (watchlist + open positions), fetches quotes, detects stocks that moved
 * >= MOVE_THRESHOLD_PCT today, and creates a per-symbol notification.
 * Deduped per user+symbol+day via the `big_move_dedupe` ledger — the claim
 * survives notification deletion, so "clear read" can never resurrect a
 * same-day move (the browser POST path claims the same ledger in
 * real-time). Also prunes ledger rows older than 7 days.
 */
export const GET: RequestHandler = async ({ request }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const start = Date.now();

	// 1. Gather all users + their tracked symbols (watchlist + open positions).
	const { data: watchlistRows, error: watchlistError } = await supabaseAdmin
		.from('watchlist')
		.select('user_id, symbol');
	const { data: positionRows, error: positionError } = await supabaseAdmin
		.from('assets')
		.select('user_id, symbol')
		.eq('is_active', true);
	// A failed read is not "no users". Reporting ok here skipped the day's
	// alerts for everyone while looking like a quiet day.
	if (watchlistError || positionError) {
		return Response.json(
			{ ok: false, error: watchlistError?.message ?? positionError?.message },
			{ status: 500 }
		);
	}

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
	// This cron runs once a day. A failed quote batch used to read as "no
	// movers" and answer ok — silently losing that day's alerts for every
	// user. Fail loudly instead (Vercel records the non-2xx invocation).
	const batch = await getWorkerQuotes(allSymbols);
	if (!batch) {
		return Response.json({ ok: false, error: 'quote batch unavailable' }, { status: 500 });
	}
	const quotes = workerBatchToFlat(batch);

	// 3. Detect movers (threshold filter only — dedupe moved to the claim).
	type Candidate = { userId: string; sym: string; pct: number; price: number | undefined };
	const candidates: Candidate[] = [];
	for (const [userId, symbols] of byUser) {
		for (const sym of symbols) {
			const q = quotes[sym];
			if (!q || typeof q.changePercent !== 'number') continue;
			if (Math.abs(q.changePercent) < MOVE_THRESHOLD_PCT) continue;
			candidates.push({ userId, sym, pct: q.changePercent, price: q.price });
		}
	}

	// 4. Claim every candidate in the `big_move_dedupe` ledger (ONE batched
	// atomic upsert). The ledger — not the notifications table — is the
	// dedupe authority: rows deleted via "clear read" used to resurrect the
	// same-day alert on the next run; ledger markers survive deletes.
	let claimed: Set<string>;
	try {
		claimed = await claimBigMoves(candidates.map((c) => ({ userId: c.userId, symbol: c.sym })));
	} catch (err) {
		return Response.json(
			{ ok: false, error: err instanceof Error ? err.message : String(err) },
			{ status: 500 }
		);
	}

	// 5. Insert notification rows ONLY for newly-claimed pairs — everything
	// else was already alerted today (browser real-time path or a prior run).
	const inserts: Array<{
		user_id: string;
		symbol: string;
		title: string;
		message: string;
		metric: 'change_percent';
		current_value: number;
		type: string;
		severity: string;
		action_url: string;
		is_read: boolean;
	}> = [];
	let skipped = 0;

	for (const { userId, sym, pct, price } of candidates) {
		if (!claimed.has(`${userId}|${sym}`)) {
			skipped++;
			continue;
		}

		const isGain = pct >= 0;
		const direction = isGain ? 'surged' : 'dropped';
		const emoji = isGain ? '+' : '';

		inserts.push({
			user_id: userId,
			symbol: sym,
			title: `${sym} ${emoji}${pct.toFixed(1)}%`,
			message: `${sym} ${direction} ${emoji}${pct.toFixed(1)}% today. Current price: $${price?.toFixed(2) ?? '—'}.`,
			metric: 'change_percent',
			current_value: pct,
			type: 'big_move',
			severity: isGain ? 'info' : 'warning',
			action_url: `/stock/${sym}`,
			is_read: false
		});
	}

	const alerts = inserts.length;
	if (alerts > 0) {
		try {
			await createNotifications(inserts);
		} catch (err) {
			return Response.json(
				{ ok: false, error: err instanceof Error ? err.message : String(err) },
				{ status: 500 }
			);
		}
	}

	// 6. Retention: dedupe only ever needs "today" — keep 7 days for
	// observability, prune older rows (rides this same daily cron; a failed
	// prune is non-critical and just leaves rows behind).
	const cutoff = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
	await supabaseAdmin.from('big_move_dedupe').delete().lt('alert_date', cutoff);

	const ms = Date.now() - start;

	return Response.json({
		ok: true,
		users: byUser.size,
		symbols: allSymbols.length,
		unresolved: batch.missing?.length ?? 0,
		alerts,
		skipped,
		ms
	});
};
