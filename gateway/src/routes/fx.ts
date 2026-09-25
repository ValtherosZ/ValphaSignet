/**
 * `GET /fx/latest` — latest USD-based FX reference rates (Frankfurter/ECB),
 * served publicly (rates are public data; edge cache absorbs the load).
 *
 * Caching: KV `fx:latest` (6h hot entry) fronts a long-lived `fx:backup`
 * (30d). ECB rates update once per day, so 6h staleness is harmless; if
 * Frankfurter is unreachable the backup serves last-known rates instead of
 * erroring — a frozen rate is strictly better than a blank currency toggle.
 * Response is CDN-cacheable for an hour.
 */
import type { Env } from '../env';
import { fetchFrankfurterLatest, type FxRates } from '../providers/frankfurter';
import { kvGet, kvPut } from '../lib/kv-cache';

const CACHE_HEADERS = {
	'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400'
};

const HOT_KEY = 'fx:latest';
const BACKUP_KEY = 'fx:backup';
const HOT_TTL_SEC = 6 * 3600;
const BACKUP_TTL_SEC = 30 * 86400;

export async function handleFxLatest(env: Env): Promise<Response> {
	const cached = await kvGet<FxRates>(env, HOT_KEY);
	if (cached) {
		return Response.json(cached, { headers: { ...CACHE_HEADERS, 'x-kv-cache': 'HIT' } });
	}

	const fresh = await fetchFrankfurterLatest(env);
	if (fresh && Object.keys(fresh.rates).length > 0) {
		await kvPut(env, HOT_KEY, fresh, HOT_TTL_SEC).catch(() => {});
		await kvPut(env, BACKUP_KEY, fresh, BACKUP_TTL_SEC).catch(() => {});
		return Response.json(fresh, { headers: CACHE_HEADERS });
	}

	// Frankfurter down/outage — serve the last-known fixing.
	const backup = await kvGet<FxRates>(env, BACKUP_KEY);
	if (backup) {
		return Response.json(backup, {
			headers: { ...CACHE_HEADERS, 'x-fx-stale': 'backup' }
		});
	}
	return Response.json({ error: 'fx rates unavailable' }, { status: 502 });
}
