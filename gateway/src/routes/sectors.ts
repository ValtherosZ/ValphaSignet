/**
 * `GET /sectors` — sector performance heatmap data.
 *
 * Same L1/L2/L3 cascade as other gateway routes:
 *   - **L1** Workers Cache API (global, regional)
 *   - **L2** D1 `cached_sectors` (single-row JSON, 60s TTL)
 *   - **L3** TradingView scanner (top-150 by market cap → sector aggregation)
 *
 * Cached as a single JSON blob (like `cached_news`) because sector data is a
 * single atomic unit — no per-sector rows needed.
 */
import type { Env, SectorAggregate } from '../env';
import { cacheGet, cachePut } from '../cache';
import { readCachedSectors, upsertCachedSectors } from '../db';
import { fetchSectors } from '../providers/tradingview';
import type { ExecCtx } from './news';

const SECTORS_TTL_SECS = 60;
const CACHE_KEY = 'sectors/all';
const EDGE_CACHE = 'public, max-age=30, s-maxage=60, stale-while-revalidate=300';

export async function handleSectors(env: Env, ctx?: ExecCtx): Promise<Response> {
	const background = (p: Promise<unknown>): void => {
		if (ctx) ctx.waitUntil(p);
	};
	const cutoff = new Date(Date.now() - SECTORS_TTL_SECS * 1000).toISOString();

	// ----- L1: Cache API -------------------------------------------------
	const l1Hit = await cacheGet<SectorAggregate[]>(CACHE_KEY);
	if (l1Hit) return Response.json(l1Hit, { headers: { 'Cache-Control': EDGE_CACHE, 'x-kv-cache': 'HIT' } });

	// ----- L2: D1 fresh --------------------------------------------------
	const dbHit = await readCachedSectors(env.DB, cutoff).catch(() => null);
	if (dbHit) {
		background(cachePut(CACHE_KEY, dbHit, SECTORS_TTL_SECS));
		return Response.json(dbHit, { headers: { 'Cache-Control': EDGE_CACHE } });
	}

	// ----- L3: TradingView scanner --------------------------------------
	const sectors = await fetchSectors();
	if (sectors.length === 0) {
		const stale = await readCachedSectors(env.DB, new Date(0).toISOString()).catch(() => null);
		if (stale) return Response.json(stale);
		return Response.json({ error: 'sector data unavailable' }, { status: 502 });
	}

	// Write-through to L1 + L2 (best-effort, non-blocking with ctx).
	background(upsertCachedSectors(env.DB, sectors).catch(() => {}));
	background(cachePut(CACHE_KEY, sectors, SECTORS_TTL_SECS));
	return Response.json(sectors, { headers: { 'Cache-Control': EDGE_CACHE } });
}
