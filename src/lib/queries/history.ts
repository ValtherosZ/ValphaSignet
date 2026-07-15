import { queryOptions, keepPreviousData } from '@tanstack/svelte-query';

export interface OHLCVCandle {
	date: string;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

export interface LinePoint {
	time: string;
	value: number;
	[key: string]: unknown;
}

export interface CandlePoint {
	time: string;
	open: number;
	high: number;
	low: number;
	close: number;
	[key: string]: unknown;
}

export interface VolumePoint {
	time: string;
	value: number;
	color?: string;
	[key: string]: unknown;
}

async function fetchHistory(symbol: string, range: string, interval: string): Promise<OHLCVCandle[]> {
	const res = await fetch(
		`/api/yf/history?symbol=${encodeURIComponent(symbol)}&range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`
	);
	if (!res.ok) return [];
	const json: unknown = await res.json();
	if (!Array.isArray(json)) return [];
	return json.filter(
		(c): c is OHLCVCandle =>
			typeof c === 'object' &&
			c !== null &&
			typeof (c as OHLCVCandle).date === 'string' &&
			typeof (c as OHLCVCandle).close === 'number'
	);
}

export function historyQueryOptions(symbol: string, range: string, interval = '1d') {
	return queryOptions({
		queryKey: ['history', symbol, range, interval],
		queryFn: () => fetchHistory(symbol, range, interval),
		staleTime: 5 * 60_000,
		placeholderData: keepPreviousData,
		retry: 1,
	});
}

export function candlesToLine(candles: OHLCVCandle[]): LinePoint[] {
	return candles.map((c) => ({ time: c.date, value: c.close }));
}

export function candlesToCandles(candles: OHLCVCandle[]): CandlePoint[] {
	return candles.map((c) => ({
		time: c.date,
		open: c.open,
		high: c.high,
		low: c.low,
		close: c.close,
	}));
}

export function candlesToVolume(candles: OHLCVCandle[], upColor: string, downColor: string): VolumePoint[] {
	return candles.map((c, i) => {
		const prev = candles[i - 1];
		const isUp = prev ? c.close >= prev.close : true;
		return { time: c.date, value: c.volume, color: isUp ? upColor : downColor };
	});
}
