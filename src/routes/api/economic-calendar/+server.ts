import type { RequestHandler } from '@sveltejs/kit';
import { workerUrl } from '@/lib/server/worker';
import { env } from '$env/dynamic/private';

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const FF_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

/** Dedup by title+date — prevents Svelte each_key_duplicate when the same
 *  event appears twice (Worker+FF overlap or syndicated rows). First wins. */
function dedupEco<T extends { title: string; date: string }>(events: T[]): T[] {
	const seen = new Set<string>();
	return events.filter((e) => {
		const k = `${e.title}|${e.date}`;
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
}

export const GET: RequestHandler = async ({ url }) => {
	const impact = url.searchParams.get('impact');
	const currency = url.searchParams.get('currency')?.toUpperCase();

	// Try Worker first (has D1 cache)
	const worker = workerUrl();
	if (worker) {
		try {
			const INTERNAL_SECRET = env.INTERNAL_API_SECRET || '';
			const qs = new URLSearchParams();
			if (impact) qs.set('impact', impact);
			if (currency) qs.set('currency', currency);
			const res = await fetch(
				`${worker}/economic-calendar?${qs.toString()}`,
				{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(8_000) }
			);
			if (res.ok) {
				const data = await res.json();
				if (Array.isArray(data) && data.length > 0) {
					return Response.json(dedupEco(data), { headers: CACHE_OK });
				}
			}
		} catch {}
	}

	// Fallback: fetch Forex Factory JSON directly (Vercel can reach it)
	try {
		const ffRes = await fetch(FF_URL, { signal: AbortSignal.timeout(10_000) });
		if (!ffRes.ok) return Response.json([], { headers: CACHE_OK });
		const raw = (await ffRes.json()) as Array<Record<string, string>>;
		let events = raw.map((r) => ({
			title: r.title ?? '',
			currency: r.country ?? '',
			date: r.date ?? '',
			impact: (r.impact ?? 'Low') as 'High' | 'Medium' | 'Low' | 'Holiday',
			forecast: r.forecast ?? '',
			previous: r.previous ?? '',
			actual: r.actual ?? ''
		}));
		if (impact) events = events.filter((e) => e.impact === impact);
		if (currency) events = events.filter((e) => e.currency === currency);
		return Response.json(dedupEco(events), { headers: CACHE_OK });
	} catch {
		return Response.json([], { headers: CACHE_OK });
	}
};
