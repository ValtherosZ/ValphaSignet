import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	deriveChg,
	filterRows,
	sortRows,
	TickTableElement,
	type TickRow
} from './tick-table.ts';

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

// --- instance API (vanilla-tables parity) --------------------------------
// These run without a DOM: TickTableElement falls back to a plain class when
// HTMLElement is undefined (see HTMLElementBase). Rendering is guarded, so the
// state, event-bus, and pure getView/getRows logic is exercisable in Node.

function makeTable(rows: TickRow[] = SAMPLE): TickTableElement {
	const el = new TickTableElement();
	el.setData(rows);
	return el;
}

// setData / getRows / el.data ---------------------------------------------

test('setData: stores rows and emits data:set', () => {
	const el = new TickTableElement();
	let fired = 0;
	el.on('data:set', () => fired++);
	el.setData(SAMPLE);
	assert.equal(fired, 1);
	assert.deepEqual(el.getRows(), SAMPLE);
});

test('el.data setter delegates to setData and emits', () => {
	const el = new TickTableElement();
	let fired = 0;
	el.on('data:set', () => fired++);
	el.data = SAMPLE;
	assert.equal(fired, 1);
	assert.equal(el.getRows().length, SAMPLE.length);
});

test('getRows returns source order; getView applies default date-desc', () => {
	const el = makeTable();
	assert.equal(el.getRows()[0].date, '2024-01-02');
	assert.equal(el.getView()[0].date, '2025-03-15');
});

// getState / setState ------------------------------------------------------

test('getState defaults: empty query, date/desc', () => {
	const el = makeTable();
	assert.deepEqual(el.getState(), { query: '', sortKey: 'date', sortDir: 'desc' });
});

test('setState applies query + sort and round-trips via getState', () => {
	const el = makeTable();
	el.setState({ query: '2024', sortKey: 'close', sortDir: 'asc' });
	assert.deepEqual(el.getState(), { query: '2024', sortKey: 'close', sortDir: 'asc' });
	// 2024 rows sorted asc by close -> smallest close (99) first
	assert.equal(el.getView()[0].close, 99);
});

test('setState ignores undefined keys and still emits change', () => {
	const el = makeTable();
	let changes = 0;
	el.on('change', () => changes++);
	el.setState({ sortKey: 'volume' });
	assert.equal(el.getState().sortKey, 'volume');
	assert.ok(changes >= 1);
});

// search / clearFilters ----------------------------------------------------

test('search: updates query, filters view, emits search:change + filter:change', () => {
	const el = makeTable();
	const seen: string[] = [];
	el.on('search:change', () => seen.push('search'));
	el.on('filter:change', () => seen.push('filter'));
	el.search('2024');
	assert.equal(el.getState().query, '2024');
	assert.equal(el.getView().length, 4);
	assert.ok(seen.includes('search'));
	assert.ok(seen.includes('filter'));
});

test('clearFilters: empties the query and restores all rows', () => {
	const el = makeTable();
	el.search('2024');
	assert.equal(el.getState().query, '2024');
	el.clearFilters();
	assert.equal(el.getState().query, '');
	assert.equal(el.getView().length, SAMPLE.length);
});

// sortBy / clearSort -------------------------------------------------------

test('sortBy: explicit direction sorts and emits sort:change with detail', () => {
	const el = makeTable();
	let detail: { key: string; dir: string } | undefined;
	el.on('sort:change', (d) => (detail = d as { key: string; dir: string }));
	el.sortBy('close', 'asc');
	assert.deepEqual(el.getState().sortKey, 'close');
	assert.equal(el.getState().sortDir, 'asc');
	assert.deepEqual(detail, { key: 'close', dir: 'asc' });
	assert.equal(el.getView()[0].close, 99);
});

test('sortBy: toggles direction when key unchanged and no direction given', () => {
	const el = makeTable();
	el.sortBy('close', 'asc');
	assert.equal(el.getState().sortDir, 'asc');
	el.sortBy('close');
	assert.equal(el.getState().sortDir, 'desc');
});

test('sortBy: unknown column emits error and leaves state untouched', () => {
	const el = makeTable();
	let err: unknown;
	el.on('error', (e) => (err = e));
	const before = el.getState();
	el.sortBy('nonexistent' as never);
	assert.ok(err instanceof Error, 'error event fired with an Error');
	assert.deepEqual(el.getState(), before);
});

test('clearSort: resets to date/desc', () => {
	const el = makeTable();
	el.sortBy('close', 'asc');
	el.clearSort();
	assert.deepEqual(el.getState().sortKey, 'date');
	assert.equal(el.getState().sortDir, 'desc');
});

// event bus ----------------------------------------------------------------

test('on: returned unsubscribe stops further events', () => {
	const el = makeTable();
	let count = 0;
	const off = el.on('data:set', () => count++);
	el.setData(SAMPLE);
	assert.equal(count, 1);
	off();
	el.setData(SAMPLE);
	assert.equal(count, 1);
});

test('off: removes the listener', () => {
	const el = makeTable();
	let count = 0;
	const cb = () => count++;
	el.on('data:set', cb);
	el.setData(SAMPLE);
	el.off('data:set', cb);
	el.setData(SAMPLE);
	assert.equal(count, 1);
});

test('destroy: emits destroy and is safe to call twice', () => {
	const el = makeTable();
	let count = 0;
	el.on('destroy', () => count++);
	assert.doesNotThrow(() => el.destroy());
	assert.doesNotThrow(() => el.destroy());
	assert.ok(count >= 1, 'destroy event fired at least once');
});
