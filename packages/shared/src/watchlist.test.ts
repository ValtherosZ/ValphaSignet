import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWatchlistAdd, parseWatchlistNote, parseWatchlistReorder } from './watchlist.ts';

// ---- parseWatchlistAdd ----
test('add: accepts a bare symbol', () => {
	const out = parseWatchlistAdd({ symbol: 'AAPL' });
	assert.deepEqual(out, { symbol: 'AAPL', name: null });
});
test('add: trims the symbol and caps the name', () => {
	const longName = 'x'.repeat(300);
	const out = parseWatchlistAdd({ symbol: '  MSFT ', name: longName });
	assert.equal(out?.symbol, 'MSFT');
	assert.equal(out?.name?.length, 200);
});
test('add: rejects bad payloads', () => {
	assert.equal(parseWatchlistAdd(null), null);
	assert.equal(parseWatchlistAdd({}), null);
	assert.equal(parseWatchlistAdd({ symbol: '' }), null);
	assert.equal(parseWatchlistAdd({ symbol: 'ABCDEFGHIJKLMNOPQRSTU' }), null); // >20
	assert.equal(parseWatchlistAdd({ symbol: 123 }), null);
});

// ---- parseWatchlistNote ----
test('note: accepts valid and rejects invalid', () => {
	assert.deepEqual(parseWatchlistNote({ symbol: 'TSLA', notes: 'watch earnings' }), {
		symbol: 'TSLA',
		notes: 'watch earnings'
	});
	assert.equal(parseWatchlistNote({ symbol: 'TSLA' }), null); // notes required
	assert.equal(parseWatchlistNote({ symbol: '', notes: 'x' }), null);
	assert.equal(parseWatchlistNote({ symbol: 'TSLA', notes: 'y'.repeat(2001) }), null);
});

// ---- parseWatchlistReorder ----
test('reorder: returns trimmed symbols', () => {
	assert.deepEqual(parseWatchlistReorder({ symbols: [' AAPL ', 'MSFT'] }), ['AAPL', 'MSFT']);
});
test('reorder: rejects empty arrays, non-strings, oversize', () => {
	assert.equal(parseWatchlistReorder({ symbols: [] }), null);
	assert.equal(parseWatchlistReorder({ symbols: ['AAPL', 42] }), null);
	assert.equal(parseWatchlistReorder({ symbols: ['ABCDEFGHIJKLMNOPQRSTU'] }), null);
	assert.equal(parseWatchlistReorder({ symbols: null }), null);
	assert.equal(parseWatchlistReorder(null), null);
});
