/**
 * `GET /earnings-calendar?from=&to=` — upcoming earnings dates.
 *
 * Cached in API_CACHE for 6h (keyed by date window). Budget-gated via
 * FINNHUB_BUDGET DO. Normalizes the Finnhub response into the same
 * `{ earnings: EarningsCalendarItem[] }` shape the BFF previously returned.
 */
import type { Env, EarningsCalendarItem } from '../env';
import { withBudget } from '../providers/finnhub';
import { kvGet, kvPut } from '../lib/kv-cache';

const TTL_SECS = 6 * 60 * 60;
/** Negative TTL for provider/budget FAILURE — was conflated with a genuine
 *  empty calendar and KV-cached for the full 6h, blacking out the tab. */
const NEG_TTL_SECS = 120;
const EDGE_CACHE = 'public, s-maxage=21600, stale-while-revalidate=86400';
const NO_STORE = { 'Cache-Control': 'no-store' };
const FINNHUB_TIMEOUT = 8_000;

interface FinnhubEarningsItem {
	date?: unknown;
	symbol?: unknown;
	hour?: unknown;
	eps?: unknown;
	epsEstimated?: unknown;
}

export async function handleEarningsCalendar(env: Env, search: URLSearchParams): Promise<Response> {
	const from = search.get('from') || new Date().toISOString().split('T')[0];
	const to =
		search.get('to') ||
		new Date(Date.now() + 30 * 86_400_000).toISOString().split('T')[0];
	const key = `${from}:${to}`;

	const cached = await kvGet<{ earnings: EarningsCalendarItem[] }>(env, `earnings:${key}`);
	if (cached) {
		return Response.json(cached, { headers: { 'Cache-Control': EDGE_CACHE } });
	}

	// No key configured: skip the budget DO entirely (a 'demo'-token call is
	// a guaranteed 401 that still burns budget tokens for real callers).
	if (!env.FINNHUB_API_KEY) {
		return Response.json({ earnings: [] }, { headers: NO_STORE });
	}

	const raw = await withBudget(env, async () => {
		const res = await fetch(
			`https://finnhub.io/api/v1/calendar/earnings?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&token=${env.FINNHUB_API_KEY}`,
			{ signal: AbortSignal.timeout(FINNHUB_TIMEOUT) }
		);
		if (!res.ok) return null;
		return res.json();
	}, 1_500);

	// raw === null means budget contention / timeout / upstream failure —
	// cache that ONLY briefly (120s), not the full 6h (a transient Finnhub
	// blip used to blank the calendar for hours).
	if (raw === null) {
		const neg = { earnings: [] };
		await kvPut(env, `earnings:${key}`, neg, NEG_TTL_SECS);
		return Response.json(neg, { headers: NO_STORE });
	}

	// Genuine 2xx payload (empty calendar included) — long cache is correct.
	const data: { earnings: EarningsCalendarItem[] } = {
		earnings: normalize((raw as { earningsCalendar: unknown[] }).earningsCalendar)
	};

	await kvPut(env, `earnings:${key}`, data, TTL_SECS);

	return Response.json(data, { headers: data.earnings.length > 0 ? { 'Cache-Control': EDGE_CACHE } : NO_STORE });
}

function normalize(raw: unknown): EarningsCalendarItem[] {
	const arr =
		raw && typeof raw === 'object' && Array.isArray((raw as { earningsCalendar?: unknown }).earningsCalendar)
			? ((raw as { earningsCalendar: FinnhubEarningsItem[] }).earningsCalendar)
			: [];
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
