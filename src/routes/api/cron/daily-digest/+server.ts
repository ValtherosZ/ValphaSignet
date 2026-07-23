import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';
import { createNotification } from '@/lib/db/alert-rules';

const CRON_SECRET = process.env.CRON_SECRET;

type DigestMover = { symbol: string; changePercent: number; price?: number };

function unauthorized() {
	return new Response(' unauthorized', { status: 401 });
}

/**
 * Daily Movers Digest — runs end-of-day (US close). For every user with open
 * positions, computes the day's biggest gainer + biggest loser + count of
 * holdings that moved >5%, then writes ONE in-app notification summarizing it.
 *
 * Additionally sends a branded HTML digest email to users who opted in via
 * email_digest_enabled.
 *
 * Deduped: skips a user who already has a daily_digest notification created
 * today, so a re-run (or manual trigger) doesn't double-post.
 */
export const GET: RequestHandler = async ({ request, url }) => {
	// Test hook: ?testEmailTo=you@example.com — sends one sample digest with AI briefing.
	const testEmailTo = url.searchParams.get('testEmailTo');
	if (testEmailTo) {
		const { sendDigestEmail, isEmailConfigured } = await import('@/lib/email');
		if (!isEmailConfigured()) {
			return Response.json({ ok: false, error: 'RESEND_API_KEY not set' }, { status: 503 });
		}

		// Fetch AI briefing from the Worker.
		const worker = process.env.WORKER_URL || process.env.VITE_WORKER_URL || '';
		const secret = process.env.INTERNAL_API_SECRET || '';
		let marketBriefing: string | null = null;
		if (worker && secret) {
			try {
				const res = await fetch(`${worker.replace(/\/+$/, '')}/daily-insight`, {
					headers: { Authorization: `Bearer ${secret}` },
					signal: AbortSignal.timeout(20_000)
				});
				if (res.ok) {
					const data = await res.json() as { insight?: string };
					marketBriefing = data.insight || null;
				}
			} catch {}
		}

		// Sample movers for the test email.
		const sampleMovers: DigestMover[] = [
			{ symbol: 'NVDA', changePercent: -2.21, price: 207.37 },
			{ symbol: 'KTOS', changePercent: 4.28, price: 49.94 },
			{ symbol: 'AVGO', changePercent: -1.96, price: 389.04 },
			{ symbol: 'BA', changePercent: -0.43, price: 207.75 },
		];

		const dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
		const result = await sendDigestEmail({
			to: testEmailTo,
			date: dateStr,
			gainers: sampleMovers.filter((m) => m.changePercent >= 0),
			losers: sampleMovers.filter((m) => m.changePercent < 0).sort((a, b) => a.changePercent - b.changePercent),
			bigMovers: sampleMovers.filter((m) => Math.abs(m.changePercent) >= 5),
			isFreeTier: false,
			marketBriefing,
		});

		return Response.json({
			ok: !!result.ok,
			error: result.error,
			marketBriefing: marketBriefing?.slice(0, 200) + (marketBriefing && marketBriefing.length > 200 ? '...' : ''),
			movers: sampleMovers,
		});
	}

	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const start = Date.now();

	// Lazy imports for email pipeline (avoids loading Clerk/Resend on every cold start).
	const { getDigestSubscribers } = await import('@/lib/db/notification-preferences');
	const { getUserEmail } = await import('@/lib/server/clerk-user');
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { sendDigestEmail, isEmailConfigured } = await import('@/lib/email');

	// Pre-fetch the set of users who want the digest email.
	const emailWanted = isEmailConfigured() ? new Set(await getDigestSubscribers()) : new Set<string>();
	const emailCache = new Map<string, string | null>();
	async function emailFor(uid: string): Promise<string | null> {
		if (!emailCache.has(uid)) emailCache.set(uid, await getUserEmail(uid));
		return emailCache.get(uid)!;
	}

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
	for (const r of (userRows ?? []) as Array<{ user_id: string; symbol: string }>) {
		if (!r.user_id || !r.symbol) continue;
		if (!byUser.has(r.user_id)) byUser.set(r.user_id, new Set());
		byUser.get(r.user_id)!.add(r.symbol.toUpperCase());
	}

	if (byUser.size === 0) {
		return Response.json({ ok: true, users: 0, digests: 0, emailsSent: 0, ms: Date.now() - start });
	}

	// 2. Batch-fetch quotes for ALL symbols across users (one gateway call).
	const allSymbols = [...new Set([...byUser.values()].flatMap((s) => [...s]))];
	const batch = await getWorkerQuotes(allSymbols).catch(() => null);
	const quotes = batch ? workerBatchToFlat(batch) : {};

	// Fetch AI market briefing from the Worker (once-daily, cached per day).
	let marketBriefing: string | null = null;
	const worker = process.env.WORKER_URL || process.env.VITE_WORKER_URL || '';
	const secret = process.env.INTERNAL_API_SECRET || '';
	if (worker && secret) {
		try {
			const res = await fetch(`${worker.replace(/\/+$/, '')}/daily-insight`, {
				headers: { Authorization: `Bearer ${secret}` },
				signal: AbortSignal.timeout(15_000)
			});
			if (res.ok) {
				const data = await res.json() as { insight?: string };
				marketBriefing = data.insight || null;
			}
		} catch {}
	}

	// 3. Per-user digest.
	const todayPrefix = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
	const dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	let digests = 0;
	let skipped = 0;
	let emailsSent = 0;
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
			const movers: { symbol: string; changePercent: number; price?: number }[] = [];
			for (const sym of symbols) {
				const q = quotes[sym];
				if (q && typeof q.changePercent === 'number') {
					movers.push({ symbol: sym, changePercent: q.changePercent, price: q.price });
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

			// Email digest for users who opted in.
			if (emailWanted.has(userId)) {
				const to = await emailFor(userId);
				if (to) {
					const subStatus = await getSubscriptionStatus(userId);
					const isFreeTier = subStatus === 'free';

					if (isFreeTier) {
						// Free: top 3 biggest movers by absolute % change.
						const topMovers = [...movers]
							.sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
							.slice(0, 3);
						const result = await sendDigestEmail({
							to,
							date: dateStr,
							gainers: topMovers as DigestMover[],
							losers: [],
							bigMovers: [],
							isFreeTier: true,
							totalHoldings: movers.length,
							marketBriefing,
						});
						if (result.ok) emailsSent++;
					} else {
						// Premium: top 5 gainers + top 5 losers.
						const gainers = movers.filter((m) => m.changePercent >= 0).slice(0, 5);
						const losers = movers.filter((m) => m.changePercent < 0).slice(-5).reverse();
						const result = await sendDigestEmail({
							to,
							date: dateStr,
							gainers: gainers as DigestMover[],
							losers: losers as DigestMover[],
							bigMovers: bigMovers as DigestMover[],
							isFreeTier: false,
							marketBriefing,
						});
						if (result.ok) emailsSent++;
					}
				}
			}
		} catch (err) {
			errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
		}
	}

	const ms = Date.now() - start;

	return Response.json({ ok: true, users: byUser.size, digests, skipped, emailsSent, errors, ms });
};
