import type { RequestHandler } from '@sveltejs/kit';
import type { EarningsCalendarItem } from '$lib/queries/calendar';
import { env } from '$env/dynamic/private';

const CACHE_TTL = 60 * 60_000;
// Finnhub's calendar call runs ~2s uncached; edge-cache the JSON so the CDN
// serves repeat/cross-user hits instantly and revalidates in the background.
// Failures stay no-store so a transient Finnhub outage isn't cached.
const EDGE_CACHE = 'public, s-maxage=3600, stale-while-revalidate=86400';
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
		const eps = typeof it.eps === 'number' && Number.isFinite(it.eps) ? it.eps : null;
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

	const hit = cache.get(key);
	if (hit && Date.now() - hit.ts < CACHE_TTL) {
		return Response.json(hit.data, { headers: { 'Cache-Control': EDGE_CACHE } });
	}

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
