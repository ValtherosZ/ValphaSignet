/**
 * Runs the real journal migrations inside Postgres (PGlite: a WebAssembly
 * build, no database service needed) and checks the RPCs in
 * supabase/migrations/034_trade_fills.sql against journal-math.ts.
 *
 * The SQL is the source of truth in production; journal-math.ts is the
 * oracle. If the two ever disagree, one of the tests below fails.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { replayAll, deriveCash, type JournalFill, type LedgerFlow } from './journal-math.ts';

const MIGRATIONS = new URL('../../../supabase/migrations/', import.meta.url);

/** The migrations the journal builds on, in order. */
const SCHEMA = [
	'001_initial_schema.sql',
	'003_watchlist_journal.sql',
	'004_account_balances.sql',
	'005_user_id_text.sql',
	'012_atomic_trades.sql',
	'026_idempotency_and_atomic_cash.sql',
	'034_trade_fills.sql'
];

/**
 * 005 does `DROP CONSTRAINT IF EXISTS idx_watchlist_user_symbol` and then
 * `ADD CONSTRAINT idx_watchlist_user_symbol UNIQUE`. In 001 that name is a
 * plain index, which is not a constraint, so on a clean database the ADD
 * fails with "relation already exists". The live database never saw this
 * because its history was applied by hand. Drop the index first.
 */
const RECONCILE: Record<string, string> = {
	'005_user_id_text.sql': 'DROP INDEX IF EXISTS idx_watchlist_user_symbol;'
};

let db: PGlite | undefined;

before(async () => {
	db = new PGlite({
		extensions: { uuid_ossp },
		// NUMERIC would otherwise come back as strings like '110.0000'.
		parsers: { 1700: Number }
	});
	// The Supabase roles the migrations grant to and revoke from.
	await db.exec('CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;');
	for (const file of SCHEMA) {
		if (RECONCILE[file]) await db.exec(RECONCILE[file]);
		await db.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
	}
});

after(async () => {
	await db?.close();
});

type Row = Record<string, any>;

async function rpc(fn: string, args: Record<string, unknown>): Promise<any> {
	const keys = Object.keys(args);
	const params = keys.map((k, i) => `${k} := $${i + 1}`).join(', ');
	const { rows } = await db!.query(`SELECT ${fn}(${params}) AS result`, keys.map((k) => args[k]));
	return rows[0].result;
}

async function rows(sql: string, args: unknown[] = []): Promise<Row[]> {
	return (await db!.query(sql, args)).rows;
}

/** A timestamp at a given number of minutes past 14:00 UTC on one day. */
const T = (minutes: number) =>
	`2026-12-22T${String(14 + Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00Z`;

function apply(
	user: string,
	symbol: string,
	side: 'buy' | 'sell',
	quantity: number,
	price: number,
	tradedAt: string
): Promise<any> {
	return rpc('apply_fill', {
		p_user_id: user,
		p_symbol: symbol,
		p_side: side,
		p_quantity: quantity,
		p_price: price,
		p_traded_at: tradedAt
	});
}

async function snapshot(user: string) {
	const positions = await rows(
		'SELECT symbol, quantity, average_cost, asset_type FROM assets WHERE user_id = $1 AND is_active ORDER BY symbol',
		[user]
	);
	const closed = await rows(
		`SELECT symbol, quantity, entry_price, exit_price, pnl, pnl_percent, opened_at, closed_at,
		        fill_id IS NOT NULL AS linked, screenshot_url
		   FROM closed_trades WHERE user_id = $1 ORDER BY closed_at, symbol`,
		[user]
	);
	const cash = (await rows('SELECT cash_balance FROM wallet_settings WHERE user_id = $1', [user]))[0]
		?.cash_balance;
	const fills = await rows(
		'SELECT id, seq, symbol, side, quantity, price, traded_at, source FROM fills WHERE user_id = $1 ORDER BY traded_at, seq',
		[user]
	);
	return { positions, closed, cash, fills };
}

function near(actual: number, expected: number, epsilon = 1e-6): void {
	assert.ok(
		Math.abs(actual - expected) <= epsilon,
		`expected ${expected}, got ${actual}`
	);
}

test('buys build one position at the running average cost and take cash down', async () => {
	const u = 'u-buys';
	await apply(u, 'AAPL', 'buy', 100, 100, T(0));
	const result = await apply(u, 'AAPL', 'buy', 100, 120, T(1));
	assert.equal(result.position.quantity, 200);
	near(result.position.average_cost, 110);
	near(result.cash, -22000);
	const s = await snapshot(u);
	assert.deepEqual(s.positions, [
		{ symbol: 'AAPL', quantity: 200, average_cost: 110, asset_type: 'stock' }
	]);
	assert.equal(s.closed.length, 0);
});

test('a partial sell is one closed trade, realised against the average cost', async () => {
	const u = 'u-partial';
	await apply(u, 'AAPL', 'buy', 100, 100, T(0));
	await apply(u, 'AAPL', 'buy', 100, 120, T(1));
	const result = await apply(u, 'AAPL', 'sell', 100, 130, T(2));
	assert.equal(result.closed_trade.quantity, 100);
	near(result.closed_trade.entry_price, 110);
	near(result.closed_trade.pnl, 2000);
	near(result.closed_trade.pnl_percent, (20 / 110) * 100, 1e-3); // NUMERIC(10,4)
	// In the JSON result a timestamp is an ISO string such as 2026-12-22T14:00:00+00:00.
	assert.equal(String(result.closed_trade.opened_at).slice(0, 19), T(0).slice(0, 19));
	// The average cost does not move on a sell.
	near(result.position.average_cost, 110);
	assert.equal(result.position.quantity, 100);
	near(result.cash, -22000 + 13000);
});

test('a sell above the quantity held is rejected and changes nothing', async () => {
	const u = 'u-oversell';
	await apply(u, 'AAPL', 'buy', 100, 100, T(0));
	await apply(u, 'AAPL', 'sell', 40, 130, T(1));
	await assert.rejects(apply(u, 'AAPL', 'sell', 100, 130, T(2)), /SELL_EXCEEDS_HOLDINGS/);
	const s = await snapshot(u);
	assert.equal(s.fills.length, 2);
	assert.equal(s.closed.length, 1);
	near(s.positions[0].quantity, 60);
});

test('closing the rest removes the position and records a second closed trade', async () => {
	const u = 'u-close-all';
	await apply(u, 'AAPL', 'buy', 100, 100, T(0));
	await apply(u, 'AAPL', 'sell', 100, 90, T(1));
	const s = await snapshot(u);
	assert.deepEqual(s.positions, []);
	assert.equal(s.closed.length, 1);
	near(s.closed[0].pnl, -1000);
	near(s.cash, -1000);
});

test('a backdated fill is replayed in time order', async () => {
	const u = 'u-backdated';
	await apply(u, 'AAPL', 'buy', 100, 100, T(5));
	const result = await apply(u, 'AAPL', 'buy', 100, 80, T(1));
	near(result.position.average_cost, 90);
	const s = await snapshot(u);
	assert.equal(s.fills.length, 2);
	// The position was opened by the earlier fill, even though it was logged second.
	assert.equal(s.fills[0].price, 80);
});

test('a zero-cost position does not divide by zero', async () => {
	const u = 'u-zero-cost';
	await apply(u, 'FREE', 'buy', 10, 0, T(0));
	const result = await apply(u, 'FREE', 'sell', 10, 5, T(1));
	near(result.closed_trade.pnl, 50);
	near(result.closed_trade.pnl_percent, 0);
});

test('the position row keeps its id across rebuilds', async () => {
	const u = 'u-stable-id';
	await apply(u, 'AAPL', 'buy', 100, 100, T(0));
	const before = (await rows('SELECT id FROM assets WHERE user_id = $1', [u]))[0].id;
	await apply(u, 'AAPL', 'buy', 10, 100, T(1));
	const after = (await rows('SELECT id FROM assets WHERE user_id = $1', [u]))[0].id;
	assert.equal(after, before);
});

test('update_fill and delete_fill recompute the position, the closed trades and the cash', async () => {
	const u = 'u-edit';
	await apply(u, 'AAPL', 'buy', 100, 100, T(0));
	const sell = await apply(u, 'AAPL', 'sell', 100, 90, T(1));

	const updated = await rpc('update_fill', {
		p_user_id: u,
		p_fill_id: sell.fill.id,
		p_symbol: 'AAPL',
		p_side: 'sell',
		p_quantity: 100,
		p_price: 95,
		p_traded_at: T(1),
		p_note: 'corrected',
		p_strategy_id: null
	});
	near(updated.closed_trade.pnl, -500);
	near(updated.cash, -500);

	const deleted = await rpc('delete_fill', { p_user_id: u, p_fill_id: sell.fill.id });
	near(deleted.cash, -10000);
	const s = await snapshot(u);
	assert.equal(s.closed.length, 0);
	near(s.positions[0].quantity, 100);
});

test('moving a fill to another symbol rebuilds both symbols', async () => {
	const u = 'u-move';
	await apply(u, 'MSFT', 'buy', 10, 100, T(0));
	const moved = await rpc('update_fill', {
		p_user_id: u,
		p_fill_id: (await snapshot(u)).fills[0].id,
		p_symbol: 'aapl',
		p_side: 'buy',
		p_quantity: 10,
		p_price: 100,
		p_traded_at: T(0)
	});
	assert.equal(moved.position.symbol, 'AAPL');
	const s = await snapshot(u);
	assert.deepEqual(
		s.positions.map((p: Row) => p.symbol),
		['AAPL']
	);
});

test('a fill that does not exist is reported, not ignored', async () => {
	await assert.rejects(
		rpc('delete_fill', { p_user_id: 'u-nobody', p_fill_id: '00000000-0000-0000-0000-000000000000' }),
		/FILL_NOT_FOUND/
	);
});

test('a legacy user is converted once and keeps every number they see', async () => {
	const u = 'u-legacy';
	// What the paper model left behind: a wallet, an open position, a closed
	// trade, a deposit, and a corrupted position from the old unvalidated path.
	await db!.query(
		`INSERT INTO wallet_settings (user_id, cash_balance, currency) VALUES ($1, 5000, 'USD')`, [u]
	);
	await db!.query(
		`INSERT INTO assets (user_id, symbol, name, quantity, average_cost, asset_type, is_active, strategy_id)
		 VALUES ($1, 'AAPL', 'Apple', 50, 100, 'stock', true, NULL)`, [u]
	);
	await db!.query(
		`INSERT INTO assets (user_id, symbol, name, quantity, average_cost, asset_type, is_active)
		 VALUES ($1, 'BAD', 'Bad', -5, 10, 'stock', true)`, [u]
	);
	await db!.query(
		`INSERT INTO closed_trades (user_id, symbol, quantity, entry_price, exit_price, pnl, pnl_percent, closed_at, screenshot_url)
		 VALUES ($1, 'MSFT', 10, 200, 210, 100, 5, $2, 'https://example.test/msft.png')`, [u, T(30)]
	);
	// A closed trade that could never be a real fill (the old unvalidated path).
	await db!.query(
		`INSERT INTO closed_trades (user_id, symbol, quantity, entry_price, exit_price, pnl, pnl_percent, closed_at)
		 VALUES ($1, 'JUNK', -3, 10, 12, -6, 20, $2)`, [u, T(31)]
	);
	await db!.query(
		`INSERT INTO balance_entries (user_id, date, balance, type, amount) VALUES ($1, CURRENT_DATE, 3000, 'deposit', 3000)`,
		[u]
	);

	const cash = await rpc('rebuild_cash', { p_user_id: u });
	near(cash, 5000);

	const s = await snapshot(u);
	assert.deepEqual(
		s.fills.map((f: Row) => [f.symbol, f.side, f.source]),
		[
			['MSFT', 'buy', 'legacy'],
			['MSFT', 'sell', 'legacy'],
			['AAPL', 'buy', 'legacy']
		]
	);
	assert.deepEqual(s.positions, [
		{ symbol: 'AAPL', quantity: 50, average_cost: 100, asset_type: 'stock' },
		// The corrupted row is left alone rather than guessed at.
		{ symbol: 'BAD', quantity: -5, average_cost: 10, asset_type: 'stock' }
	]);
	assert.deepEqual(
		s.closed.map((c: Row) => [c.symbol, c.linked]),
		[
			['MSFT', true],
			// Not convertible, so not converted — and NOT deleted either.
			['JUNK', false]
		]
	);
	near(s.closed[0].pnl, 100);
	assert.equal(s.closed[0].screenshot_url, 'https://example.test/msft.png', 'the screenshot moves to the rebuilt trade');

	// The gap between the old cash and the derived cash became one ledger entry.
	const adjustments = await rows(
		`SELECT amount FROM balance_entries WHERE user_id = $1 AND type = 'adjustment'`, [u]
	);
	assert.equal(adjustments.length, 1);
	near(adjustments[0].amount, 6900);

	// Running it again changes nothing.
	await rpc('rebuild_cash', { p_user_id: u });
	assert.equal((await snapshot(u)).fills.length, 3);
	assert.equal((await snapshot(u)).closed.length, 2);
});

test('fills that share a timestamp replay in the order the batch gives them', async () => {
	// One second of a CSV export: the buy is written before the sell. Every
	// row of a batch gets the same created_at, so this order used to be
	// decided by random UUIDs.
	const at = T(10);
	const result = await rpc('apply_fills_batch', {
		p_user_id: 'u-ties',
		p_fills: JSON.stringify([
			{ symbol: 'AAPL', side: 'buy', quantity: 10, price: 100, traded_at: at },
			{ symbol: 'AAPL', side: 'sell', quantity: 5, price: 130, traded_at: at }
		])
	});
	assert.equal(result.inserted, 2);
	const s = await snapshot('u-ties');
	assert.equal(s.closed.length, 1);
	near(s.closed[0].pnl, 150);
	assert.deepEqual(s.positions, [{ symbol: 'AAPL', quantity: 5, average_cost: 100, asset_type: 'stock' }]);

	// With the rows the other way round the sell has nothing to sell.
	await assert.rejects(
		rpc('apply_fills_batch', {
			p_user_id: 'u-ties-2',
			p_fills: JSON.stringify([
				{ symbol: 'MSFT', side: 'sell', quantity: 5, price: 130, traded_at: at },
				{ symbol: 'MSFT', side: 'buy', quantity: 10, price: 100, traded_at: at }
			])
		}),
		/SELL_EXCEEDS_HOLDINGS/
	);
});

test('a new user has zero cash until they add a deposit', async () => {
	const u = 'u-new';
	const result = await apply(u, 'AAPL', 'buy', 10, 100, T(0));
	near(result.cash, -1000);
	await db!.query(
		`INSERT INTO balance_entries (user_id, date, balance, type, amount) VALUES ($1, CURRENT_DATE, 0, 'deposit', 1000)`,
		[u]
	);
	near(await rpc('rebuild_cash', { p_user_id: u }), 0);
});

test('apply_fills_batch is atomic and skips rows that already exist', async () => {
	const u = 'u-import';
	const batch = [
		{ symbol: 'AAPL', side: 'buy', quantity: 10, price: 100, traded_at: T(0) },
		{ symbol: 'MSFT', side: 'buy', quantity: 5, price: 200, traded_at: T(1) },
		{ symbol: 'AAPL', side: 'buy', quantity: 10, price: 100, traded_at: T(2) }
	];
	const first = await rpc('apply_fills_batch', { p_user_id: u, p_fills: JSON.stringify(batch) });
	assert.equal(first.inserted, 3);
	assert.equal(first.skipped, 0);
	near(first.cash, -3000);

	const again = await rpc('apply_fills_batch', { p_user_id: u, p_fills: JSON.stringify(batch) });
	assert.equal(again.inserted, 0);
	assert.equal(again.skipped, 3);
	assert.equal((await snapshot(u)).fills.length, 3);

	// One impossible row rolls back the whole import.
	await assert.rejects(
		rpc('apply_fills_batch', {
			p_user_id: u,
			p_fills: JSON.stringify([
				{ symbol: 'NVDA', side: 'buy', quantity: 1, price: 10, traded_at: T(3) },
				{ symbol: 'TSLA', side: 'sell', quantity: 1, price: 10, traded_at: T(4) }
			])
		}),
		/SELL_EXCEEDS_HOLDINGS/
	);
	assert.equal((await snapshot(u)).fills.length, 3);
});

test('a null source falls back to the default, like an absent one', async () => {
	// The DEFAULT applies only when the argument is absent; a caller that
	// sends null used to hit the NOT NULL constraint on `source`.
	const single = await rpc('apply_fill', {
		p_user_id: 'u-source', p_symbol: 'AAPL', p_side: 'buy', p_quantity: 1, p_price: 10,
		p_traded_at: T(0), p_note: null, p_strategy_id: null, p_source: null, p_import_batch_id: null
	});
	assert.ok(single.fill);
	const batch = await rpc('apply_fills_batch', {
		p_user_id: 'u-source',
		p_fills: JSON.stringify([{ symbol: 'MSFT', side: 'buy', quantity: 1, price: 20, traded_at: T(1) }]),
		p_source: null,
		p_import_batch_id: null
	});
	assert.equal(batch.inserted, 1);
	const sources = await rows('SELECT symbol, source FROM fills WHERE user_id = $1 ORDER BY symbol', ['u-source']);
	assert.deepEqual(sources, [{ symbol: 'AAPL', source: 'manual' }, { symbol: 'MSFT', source: 'csv' }]);
});

test('crypto symbols are stored as crypto positions', async () => {
	const u = 'u-crypto';
	const result = await apply(u, 'btc-usd', 'buy', 0.5, 60000, T(0));
	assert.equal(result.position.asset_type, 'crypto');
	assert.equal(result.position.symbol, 'BTC-USD');
});

test('the SQL and journal-math.ts agree on a long, generated history', async () => {
	const u = 'u-oracle';
	// Deterministic generator: buys, and sells of a random part of what is held.
	let seed = 20261222;
	const random = () => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return seed / 2147483648;
	};
	const held: Record<string, number> = {};
	const symbols = ['AAPL', 'MSFT', 'BTC-USD'];
	let minute = 0;
	let generated = 0;
	while (generated < 60) {
		minute += 1;
		const symbol = symbols[Math.floor(random() * symbols.length)];
		if (held[symbol] > 0 && random() < 0.45) {
			const quantity = Math.round(held[symbol] * random() * 100) / 100;
			if (quantity <= 0) continue;
			const price = Math.round((50 + random() * 200) * 100) / 100;
			await apply(u, symbol, 'sell', quantity, price, T(minute));
			held[symbol] = Math.round((held[symbol] - quantity) * 100) / 100;
		} else {
			const quantity = Math.round((1 + random() * 50) * 100) / 100;
			const price = Math.round((50 + random() * 200) * 100) / 100;
			await apply(u, symbol, 'buy', quantity, price, T(minute));
			held[symbol] = Math.round((held[symbol] + quantity) * 100) / 100;
		}
		generated += 1;
	}

	const s = await snapshot(u);
	const fills = s.fills.map(
		(f: Row): JournalFill => ({
			symbol: f.symbol,
			side: f.side,
			quantity: f.quantity,
			price: f.price,
			tradedAt: new Date(f.traded_at).toISOString(),
			id: f.id,
			seq: f.seq
		})
	);
	const expected = replayAll(fills);
	assert.equal(expected.error, null);

	assert.equal(s.positions.length, expected.positions.length);
	for (const position of expected.positions) {
		const actual = s.positions.find((p: Row) => p.symbol === position.symbol);
		assert.ok(actual, `missing position ${position.symbol}`);
		near(actual.quantity, position.quantity);
		// assets.average_cost is NUMERIC(18,4), so allow for its rounding.
		near(actual.average_cost, position.averageCost, 5e-5);
	}

	assert.equal(s.closed.length, expected.closedTrades.length);
	const totalPnlSql = s.closed.reduce((sum: number, c: Row) => sum + c.pnl, 0);
	const totalPnlTs = expected.closedTrades.reduce((sum, c) => sum + c.pnl, 0);
	// Each stored P&L is NUMERIC(18,4); sixty of them can drift by a few 1e-4 in total.
	near(totalPnlSql, totalPnlTs, 1e-3);

	// Realised plus unrealised is the same number whichever side computes it.
	near(s.cash, deriveCash([], fills), 1e-6);
});

test('only the service role may call the journal functions', async () => {
	const privileges = await rows(
		`SELECT p.proname,
		        has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_can,
		        has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can
		   FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
		  WHERE n.nspname = 'public'
		    AND p.proname IN ('apply_fill', 'update_fill', 'delete_fill', 'apply_fills_batch', 'rebuild_cash')`
	);
	assert.equal(privileges.length, 5);
	for (const p of privileges) {
		assert.equal(p.anon_can, false, `${p.proname} is callable by anon`);
		assert.equal(p.authenticated_can, false, `${p.proname} is callable by authenticated`);
	}
});

test('the ledger types count the way the design says', async () => {
	const ledger: LedgerFlow[] = [
		{ type: 'deposit', amount: 10000 },
		{ type: 'withdrawal', amount: 1000 },
		{ type: 'adjustment', amount: -500 },
		{ type: 'trade_pnl', amount: 9999 }
	];
	const u = 'u-ledger';
	for (const [i, e] of ledger.entries()) {
		await db!.query(
			`INSERT INTO balance_entries (user_id, date, balance, type, amount) VALUES ($1, CURRENT_DATE, 0, $2, $3)`,
			[u, e.type, e.amount]
		);
		if (i === 0) await apply(u, 'AAPL', 'buy', 1, 100, T(0));
	}
	near(await rpc('rebuild_cash', { p_user_id: u }), deriveCash(ledger, [{ symbol: 'AAPL', side: 'buy', quantity: 1, price: 100, tradedAt: T(0) }]));
});
