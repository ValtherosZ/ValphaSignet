/**
 * Runs the D1 "IN (…)" helpers against a real SQLite (node:sqlite) with more
 * values than D1's 100-bound-parameter cap, so the shape that used to fail
 * ("too many SQL variables") can never come back unnoticed.
 *
 * SQLite itself allows 32766 bound parameters, so the cap cannot be
 * reproduced here — the tests assert the parameter COUNT stays constant
 * instead, plus the semantics (cutoff, zero-price rows, dedupe, counts).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFreshQuotes, readSentPairs, countSentSince, type D1Reader } from './d1-in.ts';

// node:sqlite is unflagged from Node 22.13. Skip visibly rather than fail.
let DatabaseSync: any = null;
try {
	({ DatabaseSync } = await import('node:sqlite'));
} catch {
	/* older Node — tests below skip */
}
const skip = DatabaseSync ? false : `node:sqlite unavailable on Node ${process.version}`;

let sqlite: any;
let boundLastQuery = -1;

/** node:sqlite behind the D1Reader shape; records the parameter count of the last statement. */
const db: D1Reader = {
	prepare: (sql: string) => ({
		bind: (...values: unknown[]) => ({
			all: async <T>(): Promise<{ results: T[] }> => {
				boundLastQuery = values.length;
				return { results: sqlite.prepare(sql).all(...values) as T[] };
			}
		})
	})
};

before(() => {
	if (!DatabaseSync) return;
	sqlite = new DatabaseSync(':memory:');
	// Same shapes as gateway/migrations/0001 and 0006.
	sqlite.exec(`
		CREATE TABLE cached_quotes (
			symbol TEXT PRIMARY KEY, price REAL NOT NULL DEFAULT 0, change REAL NOT NULL DEFAULT 0,
			change_percent REAL NOT NULL DEFAULT 0, high REAL NOT NULL DEFAULT 0, low REAL NOT NULL DEFAULT 0,
			open REAL NOT NULL DEFAULT 0, previous_close REAL NOT NULL DEFAULT 0, updated_at TEXT NOT NULL
		);
		CREATE INDEX cached_quotes_updated_at_idx ON cached_quotes (updated_at DESC);
		CREATE TABLE economic_alerts_sent (
			event_key TEXT NOT NULL, user_id TEXT NOT NULL, channel TEXT NOT NULL, sent_at TEXT NOT NULL,
			PRIMARY KEY (event_key, user_id, channel)
		);
	`);
});

after(() => sqlite?.close());

const CUTOFF = '2026-12-23T10:00:00.000Z';

function seedQuotes(count: number): string[] {
	const insert = sqlite.prepare(
		'INSERT INTO cached_quotes (symbol, price, change, change_percent, updated_at) VALUES (?, ?, 0, 0, ?)'
	);
	const symbols = Array.from({ length: count }, (_, i) => `S${i}`);
	symbols.forEach((s, i) => insert.run(s, 100 + i, i % 5 === 0 ? '2026-12-23T09:00:00.000Z' : CUTOFF));
	return symbols;
}

test('reads every fresh quote far past D1’s 100-parameter cap, with TWO bound parameters', { skip }, async () => {
	const symbols = seedQuotes(250); // 250 fresh + stale rows, 250 symbols asked

	const rows = await readFreshQuotes<{ symbol: string; price: number }>(db, symbols, '2026-12-23T09:30:00.000Z');

	// Every 5th row is stale (older than the cutoff) and must be excluded.
	assert.equal(rows.length, 200);
	assert.equal(boundLastQuery, 2, 'one JSON array + one cutoff — never one ? per symbol');
	assert.ok(rows.every((r) => symbols.includes(r.symbol)));
});

test('drops rows without a usable price (a 0 used to fire every "below" rule)', { skip }, async () => {
	sqlite.exec('DELETE FROM cached_quotes');
	const put = sqlite.prepare(
		'INSERT INTO cached_quotes (symbol, price, change, updated_at) VALUES (?, ?, 0, ?)'
	);
	put.run('GOOD', 12.5, CUTOFF);
	put.run('ZERO', 0, CUTOFF);
	put.run('NEGATIVE', -3, CUTOFF);
	put.run('OTHER', 99, CUTOFF); // not requested

	const rows = await readFreshQuotes<{ symbol: string; price: number }>(db, ['GOOD', 'ZERO', 'NEGATIVE'], '2026-12-23T09:30:00.000Z');

	assert.deepEqual(rows.map((r) => r.symbol).sort(), ['GOOD']);
});

test('an empty symbol list runs no query', { skip }, async () => {
	boundLastQuery = -1;
	assert.deepEqual(await readFreshQuotes(db, [], CUTOFF), []);
	assert.equal(boundLastQuery, -1);
});

test('dedupe pairs: events × users far past the cap, only the asked-for pairs', { skip }, async () => {
	sqlite.exec('DELETE FROM economic_alerts_sent');
	const put = sqlite.prepare(
		"INSERT INTO economic_alerts_sent (event_key, user_id, channel, sent_at) VALUES (?, ?, 'all', ?)"
	);
	const events = Array.from({ length: 30 }, (_, i) => `2026-12-2${i % 10}:Event ${i}`);
	const users = Array.from({ length: 150 }, (_, i) => `user_${i}`);
	put.run(events[3], users[77], CUTOFF); // asked-for pair
	put.run(events[3], users[149], CUTOFF); // asked-for pair
	put.run('2026-12-24:Unrelated', users[77], CUTOFF); // other event
	put.run(events[3], 'user_outside', CUTOFF); // other user

	const pairs = await readSentPairs(db, events, users);

	assert.deepEqual(pairs.map((p) => `${p.event_key}|${p.user_id}`).sort(), [
		`${events[3]}|${users[149]}`,
		`${events[3]}|${users[77]}`
	]);
	assert.equal(boundLastQuery, 2, 'one JSON array for events + one for users');
});

test('sent-today counts: per user, since the cutoff, absent when none', { skip }, async () => {
	sqlite.exec('DELETE FROM economic_alerts_sent');
	const put = sqlite.prepare(
		"INSERT INTO economic_alerts_sent (event_key, user_id, channel, sent_at) VALUES (?, ?, 'all', ?)"
	);
	const today = '2026-12-23T08:00:00.000Z';
	put.run('a', 'user_a', today);
	put.run('b', 'user_a', today);
	put.run('a', 'user_b', today);
	put.run('old', 'user_a', '2026-12-22T23:00:00.000Z'); // yesterday — not counted
	put.run('a', 'user_c', today); // not asked for

	const counts = await countSentSince(db, '2026-12-23', ['user_a', 'user_b', 'user_none']);

	assert.deepEqual(
		counts.map((c) => `${c.user_id}=${c.cnt}`).sort(),
		['user_a=2', 'user_b=1']
	);
	assert.equal(boundLastQuery, 2);
	assert.deepEqual(await countSentSince(db, '2026-12-23', []), []);
});
