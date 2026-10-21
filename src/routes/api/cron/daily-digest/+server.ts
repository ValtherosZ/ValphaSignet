import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';
import { createNotifications } from '@/lib/db/alert-rules';
import { env } from '$env/dynamic/private';

const CRON_SECRET = env.CRON_SECRET;

type DigestMover = { symbol: string; changePercent: number; price?: number };

function unauthorized() {
	return Response.json({ error: 'forbidden' }, { status: 403 });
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
export const GET: RequestHandler = async ({ request }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const start = Date.now();

	// Lazy imports for email pipeline (avoids loading Clerk/Resend on every cold start).
	const { getDigestSubscribers } = await import('@/lib/db/notification-preferences');
	const { getUserEmail } = await import('@/lib/server/clerk-user');
	const { sendDigestEmail, isEmailConfigured, fetchYahoo24h, fetchYahooNews, resolveLogoUrl } = await import('@/lib/email');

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
		.select('user_id, symbol, quantity, name')
		.eq('is_active', true);
	if (userErr) {
		return Response.json({ ok: false, error: userErr.message }, { status: 500 });
	}

	// user_id → Map<symbol, { qty, name }>
	const byUser = new Map<string, Map<string, { qty: number; name: string | null }>>();
	for (const r of (userRows ?? []) as Array<{ user_id: string; symbol: string; quantity: number | null; name: string | null }>) {
		if (!r.user_id || !r.symbol) continue;
		if (!byUser.has(r.user_id)) byUser.set(r.user_id, new Map());
		byUser.get(r.user_id)!.set(r.symbol.toUpperCase(), { qty: Number(r.quantity ?? 0), name: r.name });
	}

	// 1b. Watchlist items — stocks the user tracks without owning. Watch-only
	// users also receive the digest (they "track" the market too).
	const { data: watchRows } = await supabaseAdmin
		.from('watchlist')
		.select('user_id, symbol');
	const watchByUser = new Map<string, Set<string>>();
	for (const r of (watchRows ?? []) as Array<{ user_id: string; symbol: string }>) {
		if (!r.user_id || !r.symbol) continue;
		if (!watchByUser.has(r.user_id)) watchByUser.set(r.user_id, new Set());
		watchByUser.get(r.user_id)!.add(r.symbol.toUpperCase());
	}

	if (byUser.size === 0 && watchByUser.size === 0) {
		return Response.json({ ok: true, users: 0, digests: 0, emailsSent: 0, ms: Date.now() - start });
	}

	// 2. Batch-fetch quotes for ALL symbols across users (one gateway call) —
	// portfolio holdings ∪ watchlist items.
	const allSymbols = [
		...new Set([
			...[...byUser.values()].flatMap((s) => [...s.keys()]),
			...[...watchByUser.values()].flatMap((s) => [...s])
		])
	];
	const batch = await getWorkerQuotes(allSymbols).catch(() => null);
	const quotes = batch ? workerBatchToFlat(batch) : {};

	// Display-name lookup for watchlist movers (assets already carry names) —
	// resolved via the Yahoo meta and cached across the whole run.
	const nameCache = new Map<string, string | null>();
	async function lookupName(symbol: string): Promise<string | undefined> {
		if (nameCache.has(symbol)) return nameCache.get(symbol) ?? undefined;
		const meta = await fetchYahoo24h(symbol).catch(() => null);
		const name = meta?.name ?? null;
		nameCache.set(symbol, name);
		return name ?? undefined;
	}

	// Yahoo headline cache — one fetch per symbol per run, shared across all
	// recipients holding/watching that symbol. Capped at 30 unique symbols
	// per run so the digest's subrequest budget stays bounded.
	const newsCache = new Map<string, Array<{ symbol: string; headline: string; url: string; source?: string }>>();
	async function newsFor(symbol: string): Promise<Array<{ symbol: string; headline: string; url: string; source?: string }>> {
		if (newsCache.has(symbol)) return newsCache.get(symbol)!;
		if (newsCache.size >= 30) return [];
		const items = await fetchYahooNews(symbol, 1).catch(() => []);
		newsCache.set(symbol, items);
		return items;
	}
	async function topNewsFor(symbols: string[]): Promise<Array<{ symbol: string; headline: string; url: string; source?: string }>> {
		const out: Array<{ symbol: string; headline: string; url: string; source?: string }> = [];
		for (const sym of symbols.slice(0, 5)) {
			const [first] = await newsFor(sym);
			if (first) out.push(first);
		}
		return out;
	}

	// Logo lookup (email-safe PNGs) for DISPLAYED movers — cached across the
	// whole run (most users share popular symbols).
	const logoCache = new Map<string, string | null>();
	async function lookupLogo(symbol: string): Promise<string | null> {
		if (logoCache.has(symbol)) return logoCache.get(symbol) ?? null;
		const logo = await resolveLogoUrl(symbol).catch(() => null);
		logoCache.set(symbol, logo);
		return logo;
	}

	// 2b. Market indices strip (shared across all recipients, fetched once per run).
	const INDEX_DEFS: Array<{ symbol: string; label: string }> = [
		{ symbol: 'BTC-USD', label: 'BTC' },
		{ symbol: 'ETH-USD', label: 'ETH' },
		{ symbol: '^IXIC', label: 'NASDAQ' },
		{ symbol: '^GSPC', label: 'S&P 500' },
		{ symbol: '^SET.BK', label: 'SET' }
	];
	const indices: Array<{ symbol: string; label: string; price?: number; changePercent?: number }> = [];
	await Promise.all(
		INDEX_DEFS.map(async (def) => {
			const meta = await fetchYahoo24h(def.symbol).catch(() => null);
			if (meta && (meta.price != null || meta.closes.length > 0)) {
				indices.push({
					symbol: def.symbol,
					label: def.label,
					price: meta.price ?? meta.closes[meta.closes.length - 1],
					changePercent: meta.changePercent
				});
			}
		})
	);
	const indicesSorted = INDEX_DEFS.map((d) => indices.find((i) => i.symbol === d.symbol)).filter((x): x is NonNullable<typeof x> => !!x);

	// Fetch AI market briefing from the Worker (once-daily, cached per day).
	let marketBriefing: string | null = null;
	const worker = env.WORKER_URL || env.VITE_WORKER_URL || '';
	const secret = env.INTERNAL_API_SECRET || '';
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

	// 3. Batched dedupe: ONE query for today's daily_digest rows replaces a
	// serial per-user count (one round-trip per user, every run).
	const todayPrefix = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
	const { data: digestedToday } = await supabaseAdmin
		.from('notifications')
		.select('user_id')
		.eq('type', 'daily_digest')
		.gte('created_at', todayPrefix);
	const alreadyDigested = new Set(
		((digestedToday ?? []) as Array<{ user_id: string }>).map((r) => r.user_id)
	);

	// 3b. Batched tier lookup for email recipients (was one uncached
	// getSubscriptionStatus round-trip per opted-in user).
	const tiers = new Map<string, string>();
	const tierTargets = [...emailWanted].filter((uid) => byUser.has(uid));
	if (tierTargets.length > 0) {
		const { data: profileRows } = await supabaseAdmin
			.from('user_profiles')
			.select('user_id,subscription_status')
			.in('user_id', tierTargets);
		for (const p of (profileRows ?? []) as Array<{ user_id: string; subscription_status: string }>) {
			tiers.set(p.user_id, p.subscription_status);
		}
	}

	const dateStr = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
	let digests = 0;
	let skipped = 0;
	const errors: string[] = [];

	// 4. Compose all digests first, insert in ONE batch, and only then send
	// emails — an email must never go out before its dedupe row exists (a
	// failed insert would otherwise re-email everyone on the re-run).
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
	const composed = new Map<string, { movers: DigestMover[]; bigMovers: DigestMover[]; watchlist: DigestMover[]; portfolio?: { value: number; dayChangePct: number; dayChangeUsd: number } }>();
	const allUsers = new Set([...byUser.keys(), ...watchByUser.keys()]);

	for (const userId of allUsers) {
		try {
			// Dedupe: skip if a daily_digest from today already exists for this user.
			if (alreadyDigested.has(userId)) {
				skipped++;
				continue;
			}

			const holdings = byUser.get(userId) ?? new Map<string, { qty: number; name: string | null }>();

			// Build per-symbol % change list (+ portfolio totals from quantity × price).
			const movers: { symbol: string; name?: string; changePercent: number; price?: number; logo?: string | null }[] = [];
			let value = 0;
			let prevValue = 0;
			for (const [sym, info] of holdings) {
				const q = quotes[sym];
				if (q && typeof q.changePercent === 'number') {
					movers.push({ symbol: sym, changePercent: q.changePercent, price: q.price, name: info.name ?? undefined });
					const price = typeof q.price === 'number' ? q.price : 0;
					// previous close implied from price and % change (approximation from batch quote).
					const prevClose = q.changePercent > -100 ? price / (1 + q.changePercent / 100) : price;
					value += info.qty * price;
					prevValue += info.qty * prevClose;
				}
			}

			// Watchlist movers — tracked symbols NOT already held (those show in
			// the portfolio section). Top 3 by absolute % change.
			const watchlist: { symbol: string; name?: string; changePercent: number; price?: number; logo?: string | null }[] = [];
			for (const sym of watchByUser.get(userId) ?? new Set<string>()) {
				if (holdings.has(sym)) continue;
				const q = quotes[sym];
				if (q && typeof q.changePercent === 'number') {
					watchlist.push({ symbol: sym, changePercent: q.changePercent, price: q.price });
				}
			}
			watchlist.sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent));
			const watchTop = watchlist.slice(0, 5);
			// Resolve names + logos for the rows that will actually display:
			// top-8 portfolio movers by |%| (covers 4 gainers + 4 losers) and
			// the top-5 watchlist rows.
			const displaySet = [...movers]
				.sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
				.slice(0, 8)
				.concat(watchTop);
			await Promise.all(
				displaySet.map(async (m) => {
					if (!m.name) m.name = await lookupName(m.symbol);
					m.logo = await lookupLogo(m.symbol);
				})
			);

			if (movers.length === 0 && watchTop.length === 0) {
				skipped++;
				continue;
			}

			const portfolio =
				value > 0
					? {
							value,
							dayChangeUsd: value - prevValue,
							dayChangePct: prevValue > 0 ? ((value - prevValue) / prevValue) * 100 : 0
						}
					: undefined;

			// Summary line covers portfolio movers when present, else watchlist.
			const summaryList = movers.length > 0 ? movers : watchTop;
			summaryList.sort((a, b) => b.changePercent - a.changePercent);
			const top = summaryList[0];
			const bottom = summaryList[summaryList.length - 1];
			const bigMovers = movers.filter((m) => Math.abs(m.changePercent) >= 5);

			// Compose a compact summary line.
			const parts: string[] = [];
			parts.push(`${top.symbol} ${top.changePercent >= 0 ? '+' : ''}${top.changePercent.toFixed(1)}%`);
			if (bottom.symbol !== top.symbol) {
				parts.push(`${bottom.symbol} ${bottom.changePercent >= 0 ? '+' : ''}${bottom.changePercent.toFixed(1)}%`);
			}
			if (movers.length === 0) parts.push('watchlist');
			if (bigMovers.length > 0) {
				parts.push(`${bigMovers.length} moved >5%`);
			}
			const message = parts.join(' • ');

			// Severity reflects net direction of the top mover (cosmetic).
			const severity = top.changePercent >= 0 ? 'info' : 'warning';

			inserts.push({
				user_id: userId,
				symbol: top.symbol,
				title: "Today's Movers",
				message,
				metric: 'change_percent',
				current_value: top.changePercent,
				type: 'daily_digest',
				severity,
				action_url: '/analytics',
				is_read: false
			});
			composed.set(userId, {
				movers: movers as DigestMover[],
				bigMovers: bigMovers as DigestMover[],
				watchlist: watchTop as DigestMover[],
				portfolio
			});
		} catch (err) {
			errors.push(`${userId}: ${err instanceof Error ? err.message : String(err)}`);
		}
	}

	digests = inserts.length;
	if (digests > 0) {
		try {
			await createNotifications(inserts);
		} catch (err) {
			return Response.json(
				{ ok: false, error: err instanceof Error ? err.message : String(err) },
				{ status: 500 }
			);
		}
	}

	// 5. Emails — strictly after the dedupe rows exist (see step 4 note).
	let emailsSent = 0;
	if (emailWanted.size > 0) {
		for (const userId of composed.keys()) {
			if (!emailWanted.has(userId)) continue;
			try {
				const to = await emailFor(userId);
				if (!to) continue;
				const isFreeTier = (tiers.get(userId) ?? 'free') === 'free';
				const { movers, bigMovers, watchlist, portfolio } = composed.get(userId)!;

				if (isFreeTier) {
					// Free: top 3 biggest movers by absolute % change.
					const topMovers = [...movers]
						.sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
						.slice(0, 3);
					const result = await sendDigestEmail({
						to,
						date: dateStr,
						gainers: topMovers,
						losers: [],
						bigMovers: [],
						isFreeTier: true,
						totalHoldings: movers.length,
						marketBriefing,
						portfolio,
						indices: indicesSorted,
						watchlist,
						news: await topNewsFor(movers.map((m) => m.symbol))
					});
					if (result.ok) emailsSent++;
				} else {
					// Premium: top 4 gainers + top 4 losers.
					const gainers = movers.filter((m) => m.changePercent >= 0).slice(0, 4);
					const losers = movers.filter((m) => m.changePercent < 0).slice(-4).reverse();
					const result = await sendDigestEmail({
						to,
						date: dateStr,
						gainers,
						losers,
						bigMovers,
						isFreeTier: false,
						marketBriefing,
						portfolio,
						indices: indicesSorted,
						watchlist,
						news: await topNewsFor([...movers.map((m) => m.symbol), ...watchlist.map((w) => w.symbol)])
					});
					if (result.ok) emailsSent++;
				}
			} catch (err) {
				errors.push(`email ${userId}: ${err instanceof Error ? err.message : String(err)}`);
			}
		}
	}

	const ms = Date.now() - start;

	return Response.json({ ok: true, users: byUser.size, digests, skipped, emailsSent, errors, ms });
};
