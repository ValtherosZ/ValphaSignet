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

const SECTORS_TTL_SECS = 60;
const CACHE_KEY = 'sectors/all';

export async function handleSectors(env: Env): Promise<Response> {
	const cutoff = new Date(Date.now() - SECTORS_TTL_SECS * 1000).toISOString();

	// ----- L1: Cache API -------------------------------------------------
	const l1Hit = await cacheGet<SectorAggregate[]>(CACHE_KEY);
	if (l1Hit) return Response.json(l1Hit);

	// ----- L2: D1 fresh --------------------------------------------------
	const dbHit = await readCachedSectors(env.DB, cutoff).catch(() => null);
	if (dbHit) {
		await cachePut(CACHE_KEY, dbHit, SECTORS_TTL_SECS);
		return Response.json(dbHit);
	}

	// ----- L3: TradingView scanner --------------------------------------
	const sectors = await fetchSectors();
	if (sectors.length === 0) {
		const stale = await readCachedSectors(env.DB, new Date(0).toISOString()).catch(() => null);
		if (stale) return Response.json(stale);
		return Response.json({ error: 'sector data unavailable' }, { status: 502 });
	}

	// Write-through to L1 + L2 (best-effort).
	await upsertCachedSectors(env.DB, sectors).catch(() => {});
	await cachePut(CACHE_KEY, sectors, SECTORS_TTL_SECS);
	return Response.json(sectors);
}
