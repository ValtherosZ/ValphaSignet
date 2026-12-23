/**
 * User-data edge reads — hot per-user GETs fronted by the Worker (no Vercel
 * cold start). Mirrors the BFF routes byte-for-byte so the client can swap
 * endpoints without any response-shape changes:
 *
 *   GET /subscription        ← /api/subscription  (status + tier limits)
 *   GET /trades?symbol=X     ← /api/trades        (chart markers)
 *   GET /assets              ← /api/assets        (portfolio load)
 *   GET /notification-preferences ← /api/notification-preferences (read)
 *
 * Auth + per-user rate limiting come from `requireAuth` in index.ts; each
 * handler additionally requires a clerk-kind caller (the internal secret
 * must not read arbitrary users' data).
 */
import type { Env, QuoteBatchResponse } from '../env';
import {
	getUserSubscriptionStatusStrict,
	getUserProfileEmail,
	getSymbolTrades,
	getWalletSettings,
	getActiveAssets,
	getClosedTrades,
	getStrategies,
	getBalanceEntries,
	getNotificationPreferences,
	updateUserProfile
} from '../lib/supabase-rest';
import { tierLimits } from '../lib/tiers';
import { handleQuotesBatch } from './quotes';
import { clerkUserEmail } from '../lib/clerk-api';

/** Minimal execution-context shape — only `waitUntil` is used (non-blocking writes). */
type ExecCtx = { waitUntil(promise: Promise<unknown>): void };

/** Mirrors the BFF's EMBEDDED_QUOTES_TIMEOUT — quotes are best-effort.
 * 2500ms: a cold L1→D1→L3 cascade takes 0.5–2s; the old 800ms cap stripped
 * quotes from every cold first load. */
const EMBEDDED_QUOTES_TIMEOUT = 2500;
/** Max symbols per /quotes/batch call (routes/quotes.ts MAX_SYMBOLS). */
const QUOTES_BATCH_CHUNK = 50;

/** Cached known-email marker per user (first-sync dedup, per isolate). */
const syncedEmailUsers = new Set<string>();

/**
 * Keep user_profiles.email synced with Clerk. Only fires when the cached
 * email is empty (first sync per user; tracked per isolate), so the hot
 * path stays Supabase-only. The email column is the only handle admin
 * grants/lookups have — it was historically inserted as "" and never
 * updated, so email-keyed grants silently matched zero rows.
 * Lookup + caching live in the shared `lib/clerk-api` client.
 */
async function syncProfileEmailFromClerk(env: Env, userId: string): Promise<void> {
	const email = await clerkUserEmail(env, userId);
	if (email) {
		syncedEmailUsers.add(userId);
		await updateUserProfile(env, userId, { email }).catch(() => {});
	}
}

/** `GET /subscription` — current tier + its numeric limits.
 *
 * Supabase failures surface as 502 (NOT a silent 'free'): the client's
 * withFallback then engages the BFF, so a gateway-side Supabase hiccup can
 * never downgrade a paying user's tier. (Discovered live: a rotated key
 * silently returned 'free' for every user for hours.) */
export async function handleSubscription(env: Env, userId: string): Promise<Response> {
	let status: string;
	try {
		// The STRICT read. The lenient one returns 'free' when the request
		// fails and never throws, so this catch could not fire and every
		// Supabase outage downgraded paying users to 'free' with a 200.
		status = await getUserSubscriptionStatusStrict(env, userId);
	} catch (e) {
		console.error('[subscription] Supabase read failed — 502 so client falls back to BFF:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'subscription_unavailable' }, { status: 502 });
	}
	// First-sync backfill: empty cached email → Clerk lookup → write-back.
	if (
		!syncedEmailUsers.has(userId) &&
		env.CLERK_SECRET_KEY &&
		(await getUserProfileEmail(env, userId).catch(() => '')) === ''
	) {
		await syncProfileEmailFromClerk(env, userId);
	}
	return Response.json({
		status,
		limits: tierLimits(status)
	});
}

/** `GET /trades?symbol=AAPL` — positions + closed trades for one symbol. */
export async function handleTrades(env: Env, userId: string, url: URL): Promise<Response> {
	const symbol = url.searchParams.get('symbol')?.trim().toUpperCase();
	if (!symbol) return Response.json({ error: 'symbol is required' }, { status: 400 });
	const data = await getSymbolTrades(env, userId, symbol).catch(() => ({
		positions: [],
		closedTrades: []
	}));
	return Response.json(data);
}

/**
 * `GET /assets` — full portfolio load (wallet + positions + closed trades +
 * strategies + embedded quotes). Mirrors the BFF `/api/assets` GET response
 * byte-for-byte so the client can swap endpoints without shape changes.
 *
 * `?section=balances` returns the balance ledger instead (mirrors the BFF's
 * `section=balances` branch).
 */
export async function handleAssets(env: Env, userId: string, url: URL, ctx: ExecCtx): Promise<Response> {
	if (url.searchParams.get('section') === 'balances') {
		const entries = await getBalanceEntries(env, userId, 100).catch(() => []);
		return Response.json({ entries });
	}

	// Read failures are FLAGGED (degraded: true), not swallowed into a
	// confident-looking zero — mirrors the BFF /api/assets GET (see there).
	// The reads are STRICT so these catch blocks actually run: the lenient
	// helpers collapse a failed request into an empty result, which left
	// `degraded` permanently false and rendered an outage as $0 cash, no
	// positions and no history.
	let walletFailed = false;
	let positionsFailed = false;
	let historyFailed = false;
	const [wallet, positions, closedTrades, strategies] = await Promise.all([
		getWalletSettings(env, userId, { strict: true }).catch(() => {
			walletFailed = true;
			return null;
		}),
		getActiveAssets(env, userId, { strict: true }).catch(() => {
			positionsFailed = true;
			return [];
		}),
		getClosedTrades(env, userId, 50, { strict: true }).catch(() => {
			historyFailed = true;
			return [];
		}),
		getStrategies(env, userId, { strict: true }).catch(() => {
			historyFailed = true;
			return [];
		})
	]);

	// Embedded quotes: reuse the same L1/L2/L3 cascade the browser poll uses.
	// Best-effort with a 2.5s cap, exactly like the BFF (portfolio still
	// returns without quotes when the gateway is slow or down).
	// CHUNKED: /quotes/batch 400s above MAX_SYMBOLS=50, which used to
	// silently drop embedded quotes for ANY portfolio over 50 positions.
	let quotes: Record<string, unknown> = {};
	const symbols = (positions as { symbol: string }[]).map((p) => p.symbol);
	if (symbols.length > 0) {
		try {
			const batches: string[] = [];
			for (let i = 0; i < symbols.length; i += QUOTES_BATCH_CHUNK) {
				batches.push(symbols.slice(i, i + QUOTES_BATCH_CHUNK).join(','));
			}
			const results = await Promise.race([
				Promise.all(
					batches.map((b) =>
						handleQuotesBatch(env, b, ctx).then(async (r): Promise<QuoteBatchResponse | null> =>
							r.ok ? ((await r.json()) as QuoteBatchResponse) : null
						)
					)
				),
				new Promise<QuoteBatchResponse[] | null>((resolve) =>
					setTimeout(() => resolve(null), EMBEDDED_QUOTES_TIMEOUT)
				)
			]);
			if (results) {
				for (const batch of results) {
					if (batch) quotes = { ...quotes, ...batchToFlat(batch) };
				}
			}
		} catch {
			/* best-effort — portfolio still returns without quotes */
		}
	}

	return Response.json({
		positions,
		closedTrades,
		strategies,
		cash: wallet?.cash_balance ?? 0,
		quotes,
		...(walletFailed || positionsFailed || historyFailed ? { degraded: true } : {})
	});
}

/**
 * `GET /notification-preferences` — the user's LINE/email toggles (read-only;
 * writes stay on the BFF PUT). Mirrors the BFF GET response shape.
 *
 * A failed read answers 502 so the client falls back to the BFF: with a 200
 * it accepts whatever came back, and the helper used to answer a failed read
 * with the "nothing linked, everything off" defaults.
 */
export async function handleNotificationPreferences(env: Env, userId: string): Promise<Response> {
	try {
		const prefs = await getNotificationPreferences(env, userId);
		return Response.json(prefs);
	} catch (e) {
		console.error('[notification-preferences] read failed — 502 so client falls back to BFF:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'preferences_unavailable' }, { status: 502 });
	}
}

/** Flatten a quotes batch into the `symbol -> camelCase quote` map the BFF returned. */
function batchToFlat(batch: QuoteBatchResponse): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	const map = (q: { symbol: string; price: number; change: number; change_percent: number; high: number; low: number; open: number; previous_close: number }) => ({
		price: q.price,
		change: q.change,
		changePercent: q.change_percent,
		high: q.high,
		low: q.low,
		open: q.open,
		previousClose: q.previous_close
	});
	for (const q of batch.fresh ?? []) out[q.symbol] = map(q);
	for (const q of batch.stale ?? []) if (!out[q.symbol]) out[q.symbol] = map(q);
	return out;
}
