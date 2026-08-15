/**
 * User-data edge reads — hot per-user GETs fronted by the Worker (no Vercel
 * cold start). Mirrors the BFF routes byte-for-byte so the client can swap
 * endpoints without any response-shape changes:
 *
 *   GET /subscription        ← /api/subscription  (status + tier limits)
 *   GET /trades?symbol=X     ← /api/trades        (chart markers)
 *   GET /equity              ← /api/equity        (equity-curve history)
 *
 * Auth + per-user rate limiting come from `requireAuth` in index.ts; each
 * handler additionally requires a clerk-kind caller (the internal secret
 * must not read arbitrary users' data).
 */
import type { Env } from '../env';
import { getUserSubscriptionStatus, getSymbolTrades, getEquitySeries } from '../lib/supabase-rest';

/**
 * Tier numeric limits — same matrix as `src/lib/server/subscription.ts`.
 * Investor is unlimited; on the wire Infinity serializes as null, and the
 * client treats null as "no limit".
 */
const TIER_LIMITS: Record<string, { positions: number | null; watchlist: number | null; alertRules: number | null }> = {
	free: { positions: 5, watchlist: 3, alertRules: 3 },
	premium: { positions: 10, watchlist: 10, alertRules: 5 },
	investor: { positions: null, watchlist: null, alertRules: null }
};

/** `GET /subscription` — current tier + its numeric limits. */
export async function handleSubscription(env: Env, userId: string): Promise<Response> {
	const status = await getUserSubscriptionStatus(env, userId).catch(() => 'free');
	return Response.json({
		status,
		limits: TIER_LIMITS[status] ?? TIER_LIMITS.free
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
