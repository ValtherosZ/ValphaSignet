import type { RequestHandler } from '@sveltejs/kit';
import type { EarningsCalendarItem } from '$lib/queries/calendar';
import { env } from '$env/dynamic/private';
import { getWorkerEarningsCalendar, workerConfigured } from '$lib/server/worker';

// Upcoming earnings dates for a given window change at most a few times a
// day (companies confirm/reschedule) — cache long so month navigation is
// served warm: 6h in-memory, 6h CDN with 24h stale-while-revalidate.
const CACHE_TTL = 6 * 60 * 60_000;
const EDGE_CACHE = 'public, s-maxage=21600, stale-while-revalidate=86400';
const NO_STORE = 'no-store';

interface CacheEntry {
	data: { earnings: EarningsCalendarItem[] };
	ts: number;
}
const cache = new Map<string, CacheEntry>();

interface FinnhubEarningsItem {
	date?: unknown;
	symbol?: unknown;
	hour?: unknown;
	eps?: unknown;
	/** Upcoming events carry the estimate here; `eps` only populates for
	 * already-reported (past) events. */
	epsEstimated?: unknown;
}

function normalize(raw: unknown): EarningsCalendarItem[] {
	const arr =
		raw && typeof raw === 'object' && Array.isArray((raw as { earningsCalendar?: unknown }).earningsCalendar)
			? ((raw as { earningsCalendar: FinnhubEarningsItem[] }).earningsCalendar)
			: [];
	// Dedup by symbol+date — Finnhub returns duplicate rows for the same
	// symbol/date (different estimates), which would crash Svelte
	// each_key_duplicate when {#each} keys collapse to symbol within a day.
	const seen = new Set<string>();
	const out: EarningsCalendarItem[] = [];
	for (const it of arr) {
		const symbol = typeof it.symbol === 'string' ? it.symbol : '';
		const date = typeof it.date === 'string' ? it.date : '';
		if (!symbol || !date) continue;
		const dedupKey = `${symbol}|${date}`;
		if (seen.has(dedupKey)) continue;
		seen.add(dedupKey);
		const hour = typeof it.hour === 'string' ? it.hour : '';
		const eps =
			(typeof it.epsEstimated === 'number' && Number.isFinite(it.epsEstimated)
				? it.epsEstimated
				: typeof it.eps === 'number' && Number.isFinite(it.eps)
					? it.eps
					: null);
		out.push({
			symbol,
			name: '',
			date,
			time: hour === 'bmo' ? 'BMO' : hour === 'amc' ? 'AMC' : null,
			epsEstimated: eps,
			marketCap: 0
		});
	}
	return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.symbol.localeCompare(b.symbol)));
}

export const GET: RequestHandler = async ({ url }) => {
	const from = url.searchParams.get('from') || new Date().toISOString().split('T')[0];
	const to =
		url.searchParams.get('to') ||
		new Date(Date.now() + 30 * 86_400_000).toISOString().split('T')[0];
	const key = `${from}:${to}`;

	// 1. Worker gateway (API_CACHE → Finnhub, budget-gated).
	if (workerConfigured()) {
		const workerData = await getWorkerEarningsCalendar(from, to);
		if (workerData) {
			const hasData = workerData.earnings.length > 0;
			return Response.json(workerData, { headers: hasData ? { 'Cache-Control': EDGE_CACHE } : { 'Cache-Control': NO_STORE } });
		}
		// Worker unreachable → fall through to direct path
	}

	// 2. In-process cache — hot path, no I/O.
	const hit = cache.get(key);
	if (hit && Date.now() - hit.ts < CACHE_TTL) {
		return Response.json(hit.data, { headers: { 'Cache-Control': EDGE_CACHE } });
	}

	// 3. Provider.
	const FINNHUB_KEY = env.FINNHUB_API_KEY || 'demo';
	try {
		const res = await fetch(
			`https://finnhub.io/api/v1/calendar/earnings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&token=${FINNHUB_KEY}`
		);
		if (!res.ok) {
			return Response.json({ earnings: [] }, { headers: { 'Cache-Control': NO_STORE } });
		}
		const data: { earnings: EarningsCalendarItem[] } = { earnings: normalize(await res.json()) };
		cache.set(key, { data, ts: Date.now() });
		return Response.json(data, { headers: { 'Cache-Control': EDGE_CACHE } });
	} catch {
		return Response.json({ earnings: [] }, { headers: { 'Cache-Control': NO_STORE } });
	}
};
