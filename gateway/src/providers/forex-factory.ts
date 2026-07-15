/**
 * Forex Factory economic calendar JSON feed (free, unofficial).
 *
 * URL: https://nfs.faireconomy.media/ff_calendar_thisweek.json
 * Returns the current week (Sun-Sat ET) of scheduled economic events
 * with currency, impact, forecast, and previous values.
 *
 * No API key required. Feed is publicly used by many trading apps.
 */

export interface EconomicEvent {
	title: string;
	currency: string;
	date: string;
	impact: 'High' | 'Medium' | 'Low' | 'Holiday';
	forecast: string;
	previous: string;
	actual: string;
}

interface FFRawItem {
	title?: string;
	country?: string;
	date?: string;
	impact?: string;
	forecast?: string;
	previous?: string;
	actual?: string;
}

function normalizeImpact(s: string | undefined): EconomicEvent['impact'] {
	const v = (s ?? '').trim().toLowerCase();
	if (v === 'high') return 'High';
	if (v === 'medium') return 'Medium';
	if (v === 'holiday') return 'Holiday';
	return 'Low';
}

export async function fetchEconomicEvents(): Promise<EconomicEvent[]> {
	try {
		const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
			signal: AbortSignal.timeout(10_000),
			headers: { 'User-Agent': 'ValphaSignet/1.0' }
		});
		if (!res.ok) return [];
		const raw = (await res.json()) as FFRawItem[];
		return raw
			.filter((r) => r.title && r.country && r.date)
			.map((r) => ({
				title: r.title!,
				currency: r.country!,
				date: r.date!,
				impact: normalizeImpact(r.impact),
				forecast: r.forecast ?? '',
				previous: r.previous ?? '',
				actual: r.actual ?? ''
			}));
	} catch {
		return [];
	}
}
