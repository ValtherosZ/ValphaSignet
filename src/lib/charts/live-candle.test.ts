import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayBucket, mergeLiveCandle } from './live-candle.ts';

// A UTC-day bucket in seconds, and the same day as the history's date-only string.
const DAY = Date.UTC(2026, 11, 22) / 1000;
const DAY_DATE = '2026-12-22';

const live = { time: DAY, open: 151, high: 152.5, low: 150.8, close: 152.1, volume: 900 };

test('the live candle takes the day bar’s open and the wider range', () => {
	// History: opened 149.2, traded 148.5 to 153 before the page loaded.
	const merged = mergeLiveCandle(live, {
		time: DAY_DATE,
		open: 149.2,
		high: 153,
		low: 148.5,
		volume: 1_200_000
	});
	assert.deepEqual(merged, {
		time: DAY,
		open: 149.2,
		high: 153,
		low: 148.5,
		close: 152.1,
		volume: 1_200_900
	});
	// The live candle itself is not mutated: the stream keeps folding into it.
	assert.equal(live.open, 151);
	assert.equal(live.volume, 900);
});

test('a live extreme outside the day bar wins', () => {
	const merged = mergeLiveCandle(live, { time: DAY_DATE, open: 151, high: 152, low: 151.5, volume: 10 });
	assert.equal(merged.high, 152.5);
	assert.equal(merged.low, 150.8);
});

test('a history bar is matched by its day, however its time is written', () => {
	for (const time of [
		DAY_DATE,
		'2026-12-22T00:00:00Z',
		'2026-12-22T15:59:00Z',
		DAY,
		DAY + 3600,
		DAY + 86_399
	]) {
		assert.equal(dayBucket(time), DAY, String(time));
		assert.equal(mergeLiveCandle(live, { time, open: 149.2, high: 1, low: 1 }).open, 149.2, String(time));
	}
	for (const bad of ['nope', null, undefined, {}]) assert.equal(dayBucket(bad), null);
});

test('another day is left alone (the bar after midnight has no history yet)', () => {
	const other = { ...live, time: DAY + 86_400 };
	assert.equal(mergeLiveCandle(other, { time: DAY_DATE, open: 1, high: 2, low: 0.5 }), other);
});

test('a missing or unusable history bar is ignored', () => {
	assert.equal(mergeLiveCandle(live, undefined), live);
	for (const bad of [
		{ time: DAY_DATE },
		{ time: DAY_DATE, open: '149.2', high: 153, low: 148.5 },
		{ time: DAY_DATE, open: NaN, high: 153, low: 148.5 },
		{ time: DAY_DATE, open: 149.2, high: null, low: 148.5 },
		{ time: 'not a date', open: 149.2, high: 153, low: 148.5 },
		{ time: null, open: 149.2, high: 153, low: 148.5 }
	]) {
		assert.equal(mergeLiveCandle(live, bad), live);
	}
	// No volume on the bar: the streamed trades stand on their own.
	assert.equal(mergeLiveCandle(live, { time: DAY_DATE, open: 149.2, high: 153, low: 148.5 }).volume, 900);
});
