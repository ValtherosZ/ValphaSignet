import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCandles, type RawCandle } from './yahoo-finance.ts';

function raw(
	date: string,
	close: number | null,
	open: number | null = close,
	high: number | null = close,
	low: number | null = open,
	volume: number | null = 0
): RawCandle {
	return { date, open, high, low, close, volume };
}

test('cleanCandles: drops rows with null OHLC', () => {
	const out = cleanCandles([
		raw('2024-01-02', 100, 99, 101, 98, 1000),
		raw('2024-01-03', null, null, null, null, 2000),
		raw('2024-01-04', 110, 105, 112, 104, 3000),
	]);
	assert.equal(out.length, 2);
	assert.deepEqual(out[0], { date: '2024-01-02', open: 99, high: 101, low: 98, close: 100, volume: 1000 });
	assert.deepEqual(out[1], { date: '2024-01-04', open: 105, high: 112, low: 104, close: 110, volume: 3000 });
});

test('cleanCandles: forward-fills null volume from prior bar', () => {
	const out = cleanCandles([
		raw('2024-01-02', 100, 100, 100, 100, 5000),
		raw('2024-01-03', 110, 110, 110, 110, null),
	]);
	assert.equal(out[1].volume, 5000);
});

test('cleanCandles: finite-OHLC rows pass through unchanged', () => {
	const out = cleanCandles([raw('2024-01-02', 100, 95, 101, 94, 1234)]);
	assert.equal(out.length, 1);
	assert.deepEqual(out[0], { date: '2024-01-02', open: 95, high: 101, low: 94, close: 100, volume: 1234 });
});

test('cleanCandles: all-null input yields []', () => {
	assert.equal(cleanCandles([raw('x', null, null, null, null, null)]).length, 0);
	assert.equal(cleanCandles([]).length, 0);
});

test('cleanCandles: drops non-positive close', () => {
	const out = cleanCandles([
		raw('2024-01-02', 0, 0, 0, 0, 10),
		raw('2024-01-03', -5, -5, -5, -5, 10),
		raw('2024-01-04', 100, 100, 100, 100, 10),
	]);
	assert.equal(out.length, 1);
	assert.equal(out[0].date, '2024-01-04');
});

test('cleanCandles: drops non-finite (NaN/Infinity) OHLC', () => {
	const rows: RawCandle[] = [
		{ date: 'a', open: Number.NaN, high: 1, low: 1, close: 1, volume: 1 },
		{ date: 'b', open: 1, high: Number.POSITIVE_INFINITY, low: 1, close: 1, volume: 1 },
		{ date: 'c', open: 1, high: 1, low: 1, close: 1, volume: 1 },
	];
	assert.equal(cleanCandles(rows).length, 1);
	assert.equal(cleanCandles(rows)[0].date, 'c');
});

test('cleanCandles: volume forward-fills across dropped rows', () => {
	const out = cleanCandles([
		raw('2024-01-02', 100, 100, 100, 100, 7777),
		raw('2024-01-03', null, null, null, null, 9999),
		raw('2024-01-04', 110, 110, 110, 110, null),
	]);
	assert.equal(out.length, 2);
	assert.equal(out[1].volume, 9999);
});
