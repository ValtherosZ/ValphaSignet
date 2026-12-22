/**
 * Runs migration 036 (the unique index on Telegram link codes) inside
 * Postgres (PGlite) against the column shape 030 created.
 *
 * 030 itself cannot run here: its `ALTER TYPE … ADD VALUE` is not allowed in
 * a transaction block and PGlite executes a script as one. So the table is
 * created with just the columns the index and the app's code look at.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const MIGRATION = new URL('../../../supabase/migrations/036_telegram_code_unique.sql', import.meta.url);

let db: PGlite | undefined;

before(async () => {
	db = new PGlite();
	await db.exec(`
		CREATE TABLE user_notification_preferences (
			user_id TEXT PRIMARY KEY,
			telegram_pending_code TEXT,
			telegram_code_expires TIMESTAMPTZ
		);
	`);
});

after(async () => {
	await db?.close();
});

const put = (user: string, code: string | null): Promise<unknown> =>
	db!.query('INSERT INTO user_notification_preferences (user_id, telegram_pending_code) VALUES ($1, $2)', [user, code]);

test('without the index two accounts can hold the same code (the bug)', async () => {
	await put('user_a', '482913');
	await put('user_b', '482913');
	const { rows } = await db!.query(
		"SELECT user_id FROM user_notification_preferences WHERE telegram_pending_code = '482913' LIMIT 1"
	);
	assert.equal((rows[0] as { user_id: string }).user_id, 'user_a', 'an arbitrary account resolves the code');
	await db!.exec('DELETE FROM user_notification_preferences');
});

test('036 makes a pending code unique', async () => {
	await db!.exec(readFileSync(MIGRATION, 'utf8'));

	await put('user_a', '482913');
	// generateTelegramCode catches exactly this code and tries a new number.
	await assert.rejects(put('user_b', '482913'), /23505|unique constraint/);

	// A different code, and accounts with no code at all, are fine.
	await put('user_b', '109576');
	await put('user_c', null);
	await put('user_d', null);
});

test('036 is idempotent, and clearing a code frees it', async () => {
	await db!.exec(readFileSync(MIGRATION, 'utf8'));
	await db!.query("UPDATE user_notification_preferences SET telegram_pending_code = NULL WHERE user_id = 'user_a'");
	await put('user_e', '482913');
});

test('036 clears expired codes first, so a stale duplicate cannot block the index', async () => {
	await db!.exec('DROP INDEX idx_notif_pref_telegram_pending_code_uniq');
	// Two accounts with the same EXPIRED code — useless rows, but unique
	// together they would make the CREATE INDEX fail.
	await db!.query(
		`INSERT INTO user_notification_preferences (user_id, telegram_pending_code, telegram_code_expires)
		 VALUES ('user_x', '777777', now() - interval '1 hour'), ('user_y', '777777', now() - interval '2 hours')`
	);
	await db!.exec(readFileSync(MIGRATION, 'utf8'));
	const { rows } = await db!.query(
		"SELECT count(*)::int AS n FROM user_notification_preferences WHERE telegram_pending_code IS NOT NULL AND telegram_code_expires < now()"
	);
	assert.equal((rows[0] as { n: number }).n, 0);
});
