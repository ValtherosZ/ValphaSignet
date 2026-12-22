import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	replaySymbol,
	replayAll,
	cashFromFills,
	deriveCash,
	type JournalFill
} from './journal-math.ts';

const t = (minute: number) => `2026-12-22T14:${String(minute).padStart(2, '0')}:00Z`;
const fill = (
	symbol: string,
	side: 'buy' | 'sell',
	quantity: number,
	price: number,
	minute: number
): JournalFill => ({ symbol, side, quantity, price, tradedAt: t(minute) });

test('buys build one position at the running weighted average cost', () => {
	const result = replaySymbol('AAPL', [fill('AAPL', 'buy', 100, 100, 0), fill('AAPL', 'buy', 100, 120, 1)]);
	assert.ok(result.ok);
	assert.deepEqual(result.position, {
		symbol: 'AAPL',
		quantity: 200,
		averageCost: 110,
		openedAt: t(0)
	});
	assert.deepEqual(result.closedTrades, []);
});

test('a partial sell is one closed trade and leaves the average cost unchanged', () => {
	const result = replaySymbol('AAPL', [
		fill('AAPL', 'buy', 100, 100, 0),
		fill('AAPL', 'buy', 100, 120, 1),
		fill('AAPL', 'sell', 100, 130, 2)
	]);
	assert.ok(result.ok);
	assert.equal(result.closedTrades.length, 1);
	const trade = result.closedTrades[0];
	assert.equal(trade.entryPrice, 110);
	assert.equal(trade.exitPrice, 130);
	assert.equal(trade.quantity, 100);
	assert.ok(Math.abs(trade.pnl - 2000) < 1e-9);
	assert.ok(Math.abs(trade.pnlPercent - (20 / 110) * 100) < 1e-9);
	assert.equal(trade.openedAt, t(0));
	assert.equal(trade.closedAt, t(2));
	assert.deepEqual(result.position, {
		symbol: 'AAPL',
		quantity: 100,
		averageCost: 110,
		openedAt: t(0)
	});
});

test('closing the rest removes the position and records a second closed trade', () => {
	const result = replaySymbol('AAPL', [
		fill('AAPL', 'buy', 100, 100, 0),
		fill('AAPL', 'buy', 100, 120, 1),
		fill('AAPL', 'sell', 100, 130, 2),
		fill('AAPL', 'sell', 100, 90, 3)
	]);
	assert.ok(result.ok);
	assert.equal(result.position, null);
	assert.equal(result.closedTrades.length, 2);
	assert.equal(result.closedTrades[1].pnl, -2000);
});

test('a sell above the quantity held is rejected with the held amount', () => {
	const result = replaySymbol('AAPL', [
		fill('AAPL', 'buy', 100, 100, 0),
		fill('AAPL', 'sell', 150, 130, 1)
	]);
	assert.ok(!result.ok);
	assert.equal(result.code, 'SELL_EXCEEDS_HOLDINGS');
	assert.equal(result.held, 100);
	assert.equal(result.fill.quantity, 150);
	assert.match(result.message, /only 100 held/);
});

test('a later buy does not make an earlier oversell valid', () => {
	const result = replaySymbol('AAPL', [
		fill('AAPL', 'buy', 100, 100, 5),
		fill('AAPL', 'sell', 150, 130, 0)
	]);
	assert.ok(!result.ok);
	assert.equal(result.held, 0);
});

test('fills are replayed in time order, not in the order given', () => {
	const result = replaySymbol('AAPL', [
		fill('AAPL', 'buy', 100, 100, 5),
		fill('AAPL', 'buy', 100, 80, 1)
	]);
	assert.ok(result.ok);
	assert.equal(result.position?.averageCost, 90);
	assert.equal(result.position?.openedAt, t(1));
});

test('a zero-cost position has zero percent return instead of dividing by zero', () => {
	const result = replaySymbol('FREE', [fill('FREE', 'buy', 10, 0, 0), fill('FREE', 'sell', 10, 5, 1)]);
	assert.ok(result.ok);
	assert.equal(result.closedTrades[0].pnl, 50);
	assert.equal(result.closedTrades[0].pnlPercent, 0);
});

test('reopening a symbol after a full close starts a new position', () => {
	const result = replaySymbol('AAPL', [
		fill('AAPL', 'buy', 10, 100, 0),
		fill('AAPL', 'sell', 10, 110, 1),
		fill('AAPL', 'buy', 20, 200, 2)
	]);
	assert.ok(result.ok);
	assert.equal(result.closedTrades.length, 1);
	assert.equal(result.closedTrades[0].openedAt, t(0));
	assert.deepEqual(result.position, {
		symbol: 'AAPL',
		quantity: 20,
		averageCost: 200,
		openedAt: t(2)
	});
});

test('replayAll keeps symbols apart and sorts closed trades by close time', () => {
	const result = replayAll([
		fill('MSFT', 'buy', 1, 100, 0),
		fill('AAPL', 'buy', 1, 100, 0),
		fill('MSFT', 'sell', 1, 110, 5),
		fill('AAPL', 'sell', 1, 90, 3)
	]);
	assert.equal(result.error, null);
	assert.deepEqual(result.positions, []);
	assert.deepEqual(
		result.closedTrades.map((c) => c.symbol),
		['AAPL', 'MSFT']
	);
});

test('replayAll reports the first symbol that cannot be replayed', () => {
	const result = replayAll([fill('AAPL', 'sell', 1, 100, 0), fill('MSFT', 'buy', 1, 100, 0)]);
	assert.ok(result.error);
	assert.equal(result.error.code, 'SELL_EXCEEDS_HOLDINGS');
	assert.equal(result.error.fill.symbol, 'AAPL');
});

test('cashFromFills is sells minus buys', () => {
	assert.equal(
		cashFromFills([fill('AAPL', 'buy', 100, 100, 0), fill('AAPL', 'sell', 40, 150, 1)]),
		-100 * 100 + 40 * 150
	);
});

test('deriveCash counts deposits, withdrawals and adjustments, and ignores snapshot rows', () => {
	const cash = deriveCash(
		[
			{ type: 'deposit', amount: 10000 },
			{ type: 'withdrawal', amount: 1000 },
			{ type: 'adjustment', amount: -500 },
			{ type: 'trade_pnl', amount: 9999 },
			{ type: 'manual', amount: 9999 },
			{ type: 'deposit', amount: null }
		],
		[fill('AAPL', 'buy', 10, 100, 0), fill('AAPL', 'sell', 4, 150, 1)]
	);
	assert.equal(cash, 10000 - 1000 - 500 - 1000 + 600);
});
