import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveChg, filterRows, sortRows, type TickRow } from './tick-table.ts';

function row(date: string, close: number, open = close, volume = 0): TickRow {
	return { date, open, high: close, low: open, close, volume };
}

const SAMPLE: TickRow[] = [
	row('2024-01-02', 100),
	row('2024-01-03', 110),
	row('2024-01-04', 99),
	row('2024-02-10', 99),
	row('2025-03-15', 150),
];

// --- deriveChg ----------------------------------------------------------

test('deriveChg: first row always 0 (no prior close)', () => {
	const r = deriveChg(SAMPLE);
	assert.equal(r[0].chg, 0);
});

test('deriveChg: computes % change vs previous close', () => {
	const r = deriveChg(SAMPLE);
	assert.equal(r[1].chg, 10);
	assert.equal(r[2].chg, -10);
});

test('deriveChg: preserves OHLCV fields and adds chg', () => {
	const r = deriveChg([row('2024-01-02', 100, 95, 1000)]);
	assert.equal(r[0].open, 95);
	assert.equal(r[0].high, 100);
	assert.equal(r[0].low, 95);
	assert.equal(r[0].close, 100);
	assert.equal(r[0].volume, 1000);
	assert.equal('chg' in r[0], true);
});

test('deriveChg: empty input yields empty output', () => {
	assert.equal(deriveChg([]).length, 0);
});

test('deriveChg: single row chg is 0', () => {
	assert.equal(deriveChg([row('2024-01-02', 50)])[0].chg, 0);
});

// --- filterRows ---------------------------------------------------------

test('filterRows: empty/whitespace query returns all rows', () => {
	const r = deriveChg(SAMPLE);
	assert.equal(filterRows(r, '').length, SAMPLE.length);
	assert.equal(filterRows(r, '   ').length, SAMPLE.length);
});

test('filterRows: matches year (case-insensitive substring of formatted date)', () => {
	const r = deriveChg(SAMPLE);
	const res = filterRows(r, '2024');
	assert.equal(res.length, 4);
});

test('filterRows: matches month name', () => {
	const r = deriveChg(SAMPLE);
	assert.equal(filterRows(r, 'mar').length, 1);
	assert.equal(filterRows(r, 'jan').length, 3);
});

test('filterRows: no match yields empty array', () => {
	const r = deriveChg(SAMPLE);
	assert.equal(filterRows(r, '1999').length, 0);
});

test('filterRows: returns a new array (does not mutate input)', () => {
	const r = deriveChg(SAMPLE);
	const out = filterRows(r, '2024');
	assert.notEqual(out, r);
});

// --- sortRows -----------------------------------------------------------

test('sortRows: date desc (newest first)', () => {
	const r = deriveChg(SAMPLE);
	const out = sortRows(r, 'date', 'desc');
	assert.equal(out[0].date, '2025-03-15');
	assert.equal(out[out.length - 1].date, '2024-01-02');
});

test('sortRows: date asc (oldest first)', () => {
	const r = deriveChg(SAMPLE);
	const out = sortRows(r, 'date', 'asc');
	assert.equal(out[0].date, '2024-01-02');
});

test('sortRows: number asc/desc by close', () => {
	const r = deriveChg(SAMPLE);
	const asc = sortRows(r, 'close', 'asc');
	assert.equal(asc[0].close, 99);
	const desc = sortRows(r, 'close', 'desc');
	assert.equal(desc[0].close, 150);
});

test('sortRows: chg column sorts by derived value', () => {
	const r = deriveChg(SAMPLE);
	const desc = sortRows(r, 'chg', 'desc');
	assert.ok(desc[0].chg >= desc[1].chg, 'descending order');
	assert.equal(desc[0].close, 150);
	assert.equal(desc[desc.length - 1].chg, -10);
});

test('sortRows: unknown key falls back to first column (date)', () => {
	const r = deriveChg(SAMPLE);
	const out = sortRows(r, 'nonexistent' as never, 'asc');
	assert.equal(out[0].date, '2024-01-02');
});

test('sortRows: returns a new array (input untouched)', () => {
	const r = deriveChg(SAMPLE);
	const out = sortRows(r, 'close', 'desc');
	assert.notEqual(out, r);
});

// --- composition --------------------------------------------------------

test('pipeline: deriveChg -> filterRows -> sortRows', () => {
	const piped = sortRows(filterRows(deriveChg(SAMPLE), '2024'), 'close', 'desc');
	assert.equal(piped.length, 4);
	assert.equal(piped[0].close, 110);
	assert.equal(piped[piped.length - 1].close, 99);
});

test('pipeline: filter that removes everything yields empty', () => {
	const piped = sortRows(filterRows(deriveChg(SAMPLE), 'zzz'), 'date', 'desc');
	assert.equal(piped.length, 0);
});
