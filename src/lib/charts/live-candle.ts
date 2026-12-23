/**
 * The stock chart's live candle.
 *
 * The trade stream builds today's candle from the first trade that arrives
 * AFTER the page loaded. The chart then replaces today's history bar with
 * it, so the candle opened whenever the user opened the page and its high
 * and low forgot everything that happened before. The history bar holds the
 * real open and the day's range so far: fold the live candle into it.
 *
 * Pure, so the rule is unit-tested in live-candle.test.ts.
 */

export interface LiveBar {
	time: number;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

export type MaybeBar = { time?: unknown; open?: unknown; high?: unknown; low?: unknown; volume?: unknown };

function num(v: unknown): number | null {
	return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

const DAY_SECS = 86_400;

/**
 * The UTC-day bucket of a history bar's time. History candles carry
 * date-only strings (`2026-12-22`); the chart converts them the same way
 * (`toUnix` in actions/chart.ts). The live candle's time already is that
 * bucket. Null for anything that is not a date or a timestamp.
 */
export function dayBucket(time: unknown): number | null {
	let ms: number;
	if (typeof time === 'number') ms = time * 1000;
	else if (typeof time === 'string') ms = Date.parse(time.includes('T') ? time : `${time}T00:00:00Z`);
	else return null;
	if (!Number.isFinite(ms)) return null;
	return Math.floor(ms / 1000 / DAY_SECS) * DAY_SECS;
}

/**
 * The live candle with the history bar's open and the wider range. The
 * history bar is used only when it is the same day and carries real numbers;
 * otherwise the live candle is returned untouched. `volume` adds the day's
 * volume so far to the trades streamed since.
 */
export function mergeLiveCandle<T extends LiveBar>(live: T, history: MaybeBar | undefined): T {
	if (!history || dayBucket(history.time) !== live.time) return live;
	const open = num(history.open);
	const high = num(history.high);
	const low = num(history.low);
	if (open === null || high === null || low === null) return live;
	return {
		...live,
		open,
		high: Math.max(high, live.high),
		low: Math.min(low, live.low),
		volume: (num(history.volume) ?? 0) + live.volume
	};
}
