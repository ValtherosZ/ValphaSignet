/**
 * Runs the consent-ledger migrations inside Postgres (PGlite: a WebAssembly
 * build, no database service needed) and checks that the Telegram channel can
 * actually be recorded.
 *
 * Reproduces the bug first: with 023 alone, the row the Telegram toggle has
 * always written is refused by the channel CHECK constraint. 035 widens it.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url);
const sql = (file: string): string => readFileSync(new URL(file, MIGRATIONS), 'utf8');

let db: PGlite | undefined;

before(async () => {
	db = new PGlite();
	// 023 grants its deny policy to the Supabase roles.
	await db.exec('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;');
	await db.exec(sql('023_consent_log.sql'));
});

after(async () => {
	await db?.close();
});

const record = (channel: string): Promise<unknown> =>
	db!.query('INSERT INTO consent_log (user_id, channel, action) VALUES ($1, $2, $3)', ['user_a', channel, 'grant']);

const count = async (channel: string): Promise<number> => {
	const { rows } = await db!.query('SELECT count(*)::int AS n FROM consent_log WHERE channel = $1', [channel]);
	return (rows[0] as { n: number }).n;
};

test('with 023 alone the Telegram consent row is refused (the bug)', async () => {
	await record('email');
	await assert.rejects(record('telegram'), /violates check constraint/);
	assert.equal(await count('telegram'), 0);
});

test('035 lets the Telegram consent row in and keeps what was already there', async () => {
	await db!.exec(sql('035_consent_log_telegram.sql'));

	await record('telegram');
	assert.equal(await count('telegram'), 1);
	assert.equal(await count('email'), 1, 'existing rows survive');
});

test('035 is idempotent', async () => {
	await db!.exec(sql('035_consent_log_telegram.sql'));
	await record('telegram');

	const { rows } = await db!.query(
		`SELECT count(*)::int AS n FROM pg_constraint
		  WHERE conrelid = 'public.consent_log'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%channel%'`
	);
	assert.equal((rows[0] as { n: number }).n, 1, 'exactly one channel constraint remains');
	assert.equal(await count('telegram'), 2);
});

test('a channel outside the list is still refused', async () => {
	await assert.rejects(record('fax'), /violates check constraint/);
});
