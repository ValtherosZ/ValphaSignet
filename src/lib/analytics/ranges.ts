import type { DatedValue, RangeKey } from './types';

const DAY_MS = 86_400_000;

export interface RangeDef {
	value: RangeKey;
	label: string;
	/** Returns the inclusive start instant for this range, or null for "all". */
	start: (now: Date) => number | null;
}

export const RANGE_DEFS: RangeDef[] = [
	{ value: 'mtd', label: 'MTD', start: (now) => new Date(now.getFullYear(), now.getMonth(), 1).getTime() },
	{ value: '1m', label: '1M', start: (now) => now.getTime() - 30 * DAY_MS },
	{ value: '3m', label: '3M', start: (now) => now.getTime() - 90 * DAY_MS },
	{ value: '6m', label: '6M', start: (now) => now.getTime() - 182 * DAY_MS },
	{ value: 'ytd', label: 'YTD', start: (now) => new Date(now.getFullYear(), 0, 1).getTime() },
	{ value: '1y', label: '1Y', start: (now) => now.getTime() - 365 * DAY_MS },
	{ value: 'all', label: 'All', start: () => null }
];

const BY_KEY: Record<RangeKey, RangeDef> = RANGE_DEFS.reduce(
	(acc, d) => {
		acc[d.value] = d;
		return acc;
	},
	{} as Record<RangeKey, RangeDef>
);

export function rangeLabel(key: RangeKey): string {
	return BY_KEY[key].label;
}

/** Inclusive start timestamp for the range, or null when "all" (no lower bound). */
export function rangeStart(key: RangeKey, now: Date = new Date()): number | null {
	return BY_KEY[key].start(now);
}

/**
 * Slice a dated series to entries on/after the range start. "All" returns the
 * series unchanged. The first point before the cutoff (if any) is preserved so
 * return / drawdown math has a non-empty baseline rather than starting mid-curve.
 */
export function sliceSeries<T extends { date: Date }>(series: T[], key: RangeKey, now: Date = new Date()): T[] {
	if (series.length === 0) return [];
	if (key === 'all') return series;
	const cutoff = BY_KEY[key].start(now);
	if (cutoff === null) return series;
	const firstAtOrAfter = series.findIndex((p) => p.date.getTime() >= cutoff);
	if (firstAtOrAfter === -1) return [];
	const startIdx = firstAtOrAfter > 0 ? firstAtOrAfter - 1 : 0;
	return series.slice(startIdx);
}

/**
 * Which range buttons should be enabled. A range is disabled when the supplied
 * series predates the range start (i.e. there isn't enough history to fill it).
 * "All" is always enabled when the series is non-empty.
 */
export function availableRanges<T extends { date: Date }>(series: T[], now: Date = new Date()): Set<RangeKey> {
	const out = new Set<RangeKey>();
	if (series.length === 0) return out;
	const first = series[0].date.getTime();
	for (const def of RANGE_DEFS) {
		const s = def.start(now);
		if (s === null || first <= s) out.add(def.value);
	}
	return out;
}
