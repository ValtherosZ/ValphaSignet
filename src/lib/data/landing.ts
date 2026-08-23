/**
 * LANDING CONTENT GRAPH — single source for every landing surface.
 *
 * Provenance tags keep mock vs live + serving surface explicit:
 *   source  — mock (demo data) | live (real data, when wired)
 *   surface — where live data would flow from:
 *     GW     Cloudflare gateway (Worker), bearer-authed (SDK worker())
 *     BFF    SvelteKit route (/api/*), cookie-authed, SSR-prefetchable
 *     NONE   no server roundtrip (static/i18n/mock)
 *   failover — ON ERROR, what carries the UX instead (the withFallback()
 *     contract made visible in data; primary path failing must never
 *     strand the user — the LINE retry-loop lesson):
 *     mock   demo data stands in · BFF/GW the twin surface serves · none
 *
 * Copy lives in the i18n JSON dictionaries (en/th), NOT here — plans carry
 * dictionary KEYS resolved via $t() at render.
 */
import { positions, alertRules, totals, type Position, type AlertRule } from './portfolio';

export interface LandingSection<T> {
	id: 'ticker' | 'showcase' | 'alertDemo' | 'totals' | 'pricing';
	source: 'mock' | 'live';
	surface: 'NONE' | 'BFF' | 'GW';
	failover: 'mock' | 'BFF' | 'GW' | 'none';
	data: T;
}

/** Scrolling ticker items (Marquee). Mock today (tags reflect that); a
 * future live wire would fetch via GW /quotes/batch and re-tag
 * { source: 'live', surface: 'GW', failover: 'mock' } — demo rows stand in on error. */
export const ticker: LandingSection<{ symbol: string; change: number }[]> = {
	id: 'ticker',
	source: 'mock',
	surface: 'NONE',
	failover: 'none',
	data: positions.map((p) => ({ symbol: p.symbol, change: p.dayPct }))
};

/** Showcase portfolio (PositionsTable / WatchlistCard mock scenes). */
export const showcase: LandingSection<Position[]> = {
	id: 'showcase',
	source: 'mock',
	surface: 'NONE',
	failover: 'none',
	data: positions
};

/** Alert-rule demo rows (Detect scene). */
export const alertDemo: LandingSection<AlertRule[]> = {
	id: 'alertDemo',
	source: 'mock',
	surface: 'NONE',
	failover: 'none',
	data: alertRules
};

/** Portfolio totals (hero figures). */
export const landingTotals: LandingSection<typeof totals> = {
	id: 'totals',
	source: 'mock',
	surface: 'NONE',
	failover: 'none',
	data: totals
};

export interface PricingPlan {
	name: 'Free' | 'Premium' | 'Investor';
	monthly: string;
	yearly: string;
	blurbKey: string;
	monthlyNoteKey: string;
	yearlyNoteKey: string;
	ctaKey: string;
	href: string;
	primary: boolean;
	popular: boolean;
	/** Checkout path: GW = gateway /stripe/checkout (SDK worker-first, BFF failover); NONE = no payment (signup/support flow). */
	checkout: 'GW' | 'NONE';
}

/** Live Stripe catalog (Premium $10/$100, Investor $50/$498) with i18n keys. */
export const pricingPlans: LandingSection<PricingPlan[]> = {
	id: 'pricing',
	source: 'live',
	surface: 'GW',
	failover: 'BFF',
	data: [
		{
			name: 'Free',
			monthly: '$0',
			yearly: '$0',
			blurbKey: 'landing.pricing.free.blurb',
			monthlyNoteKey: 'landing.pricing.free.note',
			yearlyNoteKey: 'landing.pricing.free.note',
			ctaKey: 'landing.pricing.free.cta',
			href: '/signup',
			primary: false,
			popular: false,
			checkout: 'NONE'
		},
		{
			name: 'Premium',
			monthly: '$10',
			yearly: '$100',
			blurbKey: 'landing.pricing.premium.blurb',
			monthlyNoteKey: 'landing.pricing.premium.note',
			yearlyNoteKey: 'landing.pricing.yearlyNote',
			ctaKey: 'landing.pricing.premium.cta',
			href: '/pricing',
			primary: true,
			popular: true,
			checkout: 'GW'
		},
		{
			name: 'Investor',
			monthly: '$50',
			yearly: '$498',
			blurbKey: 'landing.pricing.investor.blurb',
			monthlyNoteKey: 'landing.pricing.investor.note',
			yearlyNoteKey: 'landing.pricing.yearlyNote',
			ctaKey: 'landing.pricing.investor.cta',
			href: '/support#investor',
			primary: false,
			popular: false,
			checkout: 'NONE'
		}
	]
};
