/**
 * User-data edge reads — hot per-user GETs fronted by the Worker (no Vercel
 * cold start). Mirrors the BFF routes byte-for-byte so the client can swap
 * endpoints without any response-shape changes:
 *
 *   GET /subscription        ← /api/subscription  (status + tier limits)
 *   GET /trades?symbol=X     ← /api/trades        (chart markers)
 *   GET /equity              ← /api/equity        (equity-curve history)
 *   GET /assets              ← /api/assets        (portfolio load)
 *   GET /notification-preferences ← /api/notification-preferences (read)
 *
 * Auth + per-user rate limiting come from `requireAuth` in index.ts; each
 * handler additionally requires a clerk-kind caller (the internal secret
 * must not read arbitrary users' data).
 */
import type { Env, QuoteBatchResponse } from '../env';
import {
	getUserSubscriptionStatus,
	getSymbolTrades,
	getEquitySeries,
	getWalletSettings,
	getActiveAssets,
	getClosedTrades,
	getStrategies,
	getBalanceEntries,
	getNotificationPreferences
} from '../lib/supabase-rest';
import { tierLimits } from '../lib/tiers';
import { handleQuotesBatch } from './quotes';

/** Minimal execution-context shape — only `waitUntil` is used (non-blocking writes). */
type ExecCtx = { waitUntil(promise: Promise<unknown>): void };

/** Mirrors the BFF's EMBEDDED_QUOTES_TIMEOUT — quotes are best-effort. */
const EMBEDDED_QUOTES_TIMEOUT = 800;

/** `GET /subscription` — current tier + its numeric limits. */
export async function handleSubscription(env: Env, userId: string): Promise<Response> {
	const status = await getUserSubscriptionStatus(env, userId).catch(() => 'free');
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
 * `GET /equity` — full equity-curve history (10k-capped, ASC-ordered —
 * see getEquitySeries). Historical data changes rarely, so the response
 * hints private 60s caching to browsers/CDNs (TanStack staleTime 60s+).
 */
export async function handleEquity(env: Env, userId: string): Promise<Response> {
	const data = await getEquitySeries(env, userId).catch(() => ({ trades: [], entries: [] }));
	return Response.json(data, {
		headers: { 'Cache-Control': 'private, max-age=60' }
	});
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

	const [wallet, positions, closedTrades, strategies] = await Promise.all([
		getWalletSettings(env, userId).catch(() => null),
		getActiveAssets(env, userId).catch(() => []),
		getClosedTrades(env, userId, 50).catch(() => []),
		getStrategies(env, userId).catch(() => [])
	]);

	// Embedded quotes: reuse the same L1/L2/L3 cascade the browser poll uses.
	// Best-effort with an 800ms cap, exactly like the BFF (portfolio still
	// returns without quotes when the gateway is slow or down).
	let quotes: Record<string, unknown> = {};
	const symbols = (positions as { symbol: string }[]).map((p) => p.symbol);
	if (symbols.length > 0) {
		try {
			const batch = await Promise.race([
				handleQuotesBatch(env, symbols.join(','), ctx).then(async (r): Promise<QuoteBatchResponse | null> =>
					r.ok ? ((await r.json()) as QuoteBatchResponse) : null
				),
				new Promise<QuoteBatchResponse | null>((resolve) =>
					setTimeout(() => resolve(null), EMBEDDED_QUOTES_TIMEOUT)
				)
			]);
			if (batch) quotes = batchToFlat(batch);
		} catch {
			/* best-effort — portfolio still returns without quotes */
		}
	}

	return Response.json({
		positions,
		closedTrades,
		strategies,
		cash: wallet?.cash_balance ?? 0,
		quotes
	});
}

/**
 * `GET /notification-preferences` — the user's LINE/email toggles (read-only;
 * writes stay on the BFF PUT). Mirrors the BFF GET response shape.
 */
export async function handleNotificationPreferences(env: Env, userId: string): Promise<Response> {
	const prefs = await getNotificationPreferences(env, userId);
	return Response.json(prefs);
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
