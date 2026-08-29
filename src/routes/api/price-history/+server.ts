import type { RequestHandler } from '@sveltejs/kit';
import { getWorkerHistory, type WorkerHistoryCandle } from '@/lib/server/worker';
import type { PriceHistory } from '@/lib/db/types';

/** Sparkline wire shape — the narrow projection getSparkline also selects. */
type SparkRow = Pick<PriceHistory, 'symbol' | 'price' | 'recorded_at'>;

const CACHE_OK = { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' };
const CACHE_ERR = { 'Cache-Control': 'no-store' };

/** Cap fan-out for the `symbols` batch form — Worker calls are cheap but not free. */
const MAX_MULTI = 8;

/**
 * Map a `hours` window onto the Worker history route's range vocabulary
 * (mirrors `hoursToRange` in analytics/benchmark.ts). Sub-month windows get
 * hourly candles for intraday resolution; longer ones daily.
 */
function hoursToRangeInterval(hours: number): { range: string; interval: string } {
	if (hours >= 365 * 24) return { range: '1y', interval: '1d' };
	if (hours >= 180 * 24) return { range: '6mo', interval: '1d' };
	if (hours >= 90 * 24) return { range: '3mo', interval: '1d' };
	if (hours >= 30 * 24) return { range: '1mo', interval: '1d' };
	return { range: '5d', interval: '60m' };
}

/** Same validity guard as `/api/yf/history`: one bad candle would blank the
 *  chart's d3 scale with NaN, so filter before returning. */
function toSparklineRow(symbol: string, c: WorkerHistoryCandle): SparkRow | null {
	if (!Number.isFinite(c.close) || c.close <= 0) return null;
	if (!Number.isFinite(new Date(c.date).getTime())) return null;
	return { symbol, price: c.close, recorded_at: c.date };
}

/** Live candles from the Worker (D1-cached Yahoo cascade); null → caller
 *  falls back to the Supabase `price_history` reads. */
async function workerSparkline(symbol: string, hours: number): Promise<SparkRow[] | null> {
	const { range, interval } = hoursToRangeInterval(hours);
	const candles = await getWorkerHistory(symbol, range, interval);
	if (!candles) return null;
	return candles
		.map((c) => toSparklineRow(symbol, c))
		.filter((r): r is SparkRow => r !== null);
}

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol');
	const hours = parseInt(url.searchParams.get('hours') || '24') || 24;
	const multi = url.searchParams.get('symbols')?.split(',').filter(Boolean).slice(0, MAX_MULTI) || [];

	if (multi.length > 0) {
		const result: Record<string, SparkRow[]> = {};
		const settled = await Promise.allSettled(multi.map((s) => workerSparkline(s, hours)));
		let missing: string[] = [];
		settled.forEach((r, i) => {
			if (r.status === 'fulfilled' && r.value && r.value.length > 0) result[multi[i]] = r.value;
			else missing.push(multi[i]);
		});
		// Frozen-but-graceful: symbols the Worker couldn't serve fall back to
		// the Supabase reads (stale data beats an empty sparkline during an outage).
		if (missing.length > 0) {
			const { getMultiSparklines } = await import('@/lib/db/market-data');
			const fb = await getMultiSparklines(missing, hours);
			fb.forEach((v, k) => {
				if (!result[k]) result[k] = v;
			});
		}
		return Response.json(result, { headers: Object.keys(result).length > 0 ? CACHE_OK : CACHE_ERR });
	}

	if (!symbol) return Response.json({ error: 'symbol or symbols required' }, { status: 400 });
	const live = await workerSparkline(symbol, hours);
	if (live && live.length > 0) return Response.json(live, { headers: CACHE_OK });

	const { getSparkline } = await import('@/lib/db/market-data');
	const data = await getSparkline(symbol, hours);
	return Response.json(data, { headers: data.length > 0 ? CACHE_OK : CACHE_ERR });
};
