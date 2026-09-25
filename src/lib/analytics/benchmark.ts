import type { PriceHistory } from '$lib/db/types';
import type { DatedValue } from './types';

const DAY_MS = 86_400_000;

export const DEFAULT_BENCHMARK = 'SPY';

/**
 * Fetch OHLCV rows for the benchmark symbol from the SvelteKit BFF
 * (`/api/price-history?symbol=&hours=`). The BFF proxies Supabase
 * `price_history`. Returns rows oldest-first.
 *
 * The cache is only warmed for symbols users hold or track — the benchmark
 * (SPY) is often neither, so an empty cache falls back to the live Yahoo
 * route (`/api/yf/history`), mapping OHLCV rows into PriceHistory shape.
 */
export async function fetchBenchmark(
	symbol: string,
	hours: number
): Promise<PriceHistory[]> {
	const url = `/api/price-history?symbol=${encodeURIComponent(symbol)}&hours=${hours}`;
	const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
	if (res.ok) {
		const data = (await res.json()) as PriceHistory[] | { error?: string };
		if (Array.isArray(data) && data.length > 0) return data;
	}
	return fetchBenchmarkLive(symbol, hours);
}

/** Map a `hours` window onto the yf route's range vocabulary. */
function hoursToRange(hours: number): string {
	if (hours >= 365 * 24) return '1y';
	if (hours >= 180 * 24) return '6mo';
	if (hours >= 90 * 24) return '3mo';
	if (hours >= 30 * 24) return '1mo';
	return '5d';
}

async function fetchBenchmarkLive(symbol: string, hours: number): Promise<PriceHistory[]> {
	const url = `/api/yf/history?symbol=${encodeURIComponent(symbol)}&range=${hoursToRange(hours)}&interval=1d`;
	const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
	if (!res.ok) return [];
	const rows = (await res.json()) as {
		date: string;
		open?: number;
		high?: number;
		low?: number;
		close: number;
		volume?: number;
	}[];
	if (!Array.isArray(rows)) return [];
	// yf returns ascending daily rows already; map into the cached-row shape
	// downstream consumers read (`recorded_at` + `price`).
	return rows.map((r) => ({
		id: `${symbol}-${r.date}`,
		symbol,
		price: r.close,
		open_price: r.open ?? null,
		high_price: r.high ?? null,
		low_price: r.low ?? null,
		volume: r.volume ?? null,
		recorded_at: r.date
	}));
}

/**
 * Down-sample potentially intraday benchmark rows to one row per day, taking
 * the last row of each UTC day as the close. Removes the weekend gap noise that
 * would otherwise distort equity/benchmark alignment.
 */
export function resampleDaily(rows: PriceHistory[]): PriceHistory[] {
	if (rows.length === 0) return [];
	const byDay = new Map<number, PriceHistory>();
	for (const r of rows) {
		const ts = new Date(r.recorded_at).getTime();
		if (Number.isNaN(ts)) continue;
		const day = Math.floor(ts / DAY_MS) * DAY_MS;
		const prev = byDay.get(day);
		if (!prev || new Date(r.recorded_at).getTime() > new Date(prev.recorded_at).getTime()) {
			byDay.set(day, r);
		}
	}
	return [...byDay.values()].sort(
		(a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
	);
}

/**
 * Build a rebased cumulative-return series (percent) from benchmark prices,
 * aligned to each requested anchor date by forward-filling the last known close
 * on/before the anchor. `100` baseline so the curve reads as "growth of $100".
 *
 * Returns null when no benchmark prices fall inside the anchor range, so the
 * caller can omit the overlay entirely instead of rendering a flat line.
 */
export function buildBenchmarkSeries(
	prices: PriceHistory[],
	anchors: Date[]
): DatedValue[] | null {
	if (anchors.length === 0 || prices.length < 2) return null;
	const daily = resampleDaily(prices);
	if (daily.length < 2) return null;

	const firstAnchor = anchors[0].getTime();
	const lastAnchor = anchors[anchors.length - 1].getTime();

	// Find the benchmark close at/before the first anchor (the rebasing base).
	let baseIdx = -1;
	for (let i = 0; i < daily.length; i++) {
		if (new Date(daily[i].recorded_at).getTime() <= firstAnchor) baseIdx = i;
	}
	if (baseIdx === -1) return null;
	const basePrice = daily[baseIdx].price;
	if (!basePrice || basePrice <= 0) return null;

	const out: DatedValue[] = [];
	let cursor = baseIdx;
	for (const anchor of anchors) {
		const t = anchor.getTime();
		while (cursor + 1 < daily.length && new Date(daily[cursor + 1].recorded_at).getTime() <= t) {
			cursor++;
		}
		// Skip benchmark points beyond the anchor range (shouldn't happen given
		// anchors are equity dates, but guards against any stray tail rows).
		if (new Date(daily[cursor].recorded_at).getTime() > lastAnchor + DAY_MS) break;
		const price = daily[cursor].price;
		out.push({ date: anchor, value: (price / basePrice) * 100 });
	}
	return out.length >= 2 ? out : null;
}

/**
 * Period return of the benchmark across the rebased series: last/first - 1.
 * Mirrors `computeReturns` so it's directly comparable to the portfolio return.
 */
export function computeBenchmarkReturn(series: DatedValue[] | null): number | null {
	if (!series || series.length < 2) return null;
	const first = series[0].value;
	const last = series[series.length - 1].value;
	if (first <= 0) return null;
	return last / first - 1;
}
