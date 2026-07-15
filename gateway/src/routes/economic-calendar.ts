/**
 * `GET /economic-calendar` — economic events from Forex Factory.
 *
 * Same L1/L2/L3 cascade:
 *   - **L1** Workers Cache API (4h TTL)
 *   - **L2** D1 `economic_events` (4h TTL, single JSON blob)
 *   - **L3** Forex Factory JSON feed (free, weekly data)
 *
 * Query params: ?impact=High&currency=USD (optional filters)
 */
import type { Env } from '../env';
import type { EconomicEvent } from '../providers/forex-factory';
import { cacheGet, cachePut } from '../cache';
import { fetchEconomicEvents } from '../providers/forex-factory';

const CACHE_KEY = 'economic-calendar/all';
const TTL_SECS = 4 * 60 * 60;

export async function handleEconomicCalendar(
	env: Env,
	search: URLSearchParams
): Promise<Response> {
	const impactFilter = search.get('impact');
	const currencyFilter = search.get('currency')?.toUpperCase();

	const cutoff = new Date(Date.now() - TTL_SECS * 1000).toISOString();

	// L1: Cache API
	const l1 = await cacheGet<EconomicEvent[]>(CACHE_KEY);
	if (l1) return Response.json(filterEvents(l1, impactFilter, currencyFilter));

	// L2: D1
	const dbRow = await env.DB
		.prepare('SELECT events FROM economic_events WHERE id = 1 AND updated_at > ?')
		.bind(cutoff)
		.first<{ events: string }>()
		.catch(() => null);

	if (dbRow) {
		try {
			const events = JSON.parse(dbRow.events) as EconomicEvent[];
			await cachePut(CACHE_KEY, events, TTL_SECS).catch(() => {});
			return Response.json(filterEvents(events, impactFilter, currencyFilter));
		} catch {}
	}

	// L3: Forex Factory
	const events = await fetchEconomicEvents();
	if (events.length > 0) {
		await Promise.all([
			cachePut(CACHE_KEY, events, TTL_SECS).catch(() => {}),
			env.DB
				.prepare(
					`INSERT INTO economic_events (id, events, updated_at) VALUES (1, ?, ?)
					ON CONFLICT(id) DO UPDATE SET events = excluded.events, updated_at = excluded.updated_at`
				)
				.bind(JSON.stringify(events), new Date().toISOString())
				.run()
				.catch(() => {})
		]);
	}

	return Response.json(filterEvents(events, impactFilter, currencyFilter));
}

function filterEvents(
	events: EconomicEvent[],
	impact?: string | null,
	currency?: string | null
): EconomicEvent[] {
	return events.filter((e) => {
		if (impact && e.impact !== impact) return false;
		if (currency && e.currency !== currency) return false;
		return true;
	});
}
