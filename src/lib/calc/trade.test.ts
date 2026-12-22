import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionSize, pnl, riskReward } from './trade.ts';

const round = (n: number, d = 6) => Number(n.toFixed(d));

// --- positionSize -------------------------------------------------------

test('positionSize: percent risk, long', () => {
	const r = positionSize({ equity: 10000, riskMode: 'percent', riskValue: 1, entry: 100, stop: 98 });
	assert.ok(r);
	assert.equal(round(r.riskAmount), 100);
	assert.equal(round(r.perShareRisk), 2);
	assert.equal(round(r.shares), 50);
	assert.equal(round(r.positionValue), 5000);
	assert.equal(round(r.equityAtRiskPct), 1);
});

test('positionSize: fixed $ risk, short (stop above entry)', () => {
	const r = positionSize({ equity: 10000, riskMode: 'fixed', riskValue: 200, entry: 50, stop: 52 });
	assert.ok(r);
	assert.equal(round(r.riskAmount), 200);
	assert.equal(round(r.perShareRisk), 2);
	assert.equal(round(r.shares), 100);
	assert.equal(round(r.positionValue), 5000);
});

test('positionSize: entry === stop -> null', () => {
	assert.equal(positionSize({ equity: 10000, riskMode: 'percent', riskValue: 1, entry: 100, stop: 100 }), null);
});

test('positionSize: non-positive equity -> null', () => {
	assert.equal(positionSize({ equity: 0, riskMode: 'percent', riskValue: 1, entry: 100, stop: 98 }), null);
	assert.equal(positionSize({ equity: -5, riskMode: 'percent', riskValue: 1, entry: 100, stop: 98 }), null);
});

test('positionSize: NaN/missing inputs -> null', () => {
	assert.equal(positionSize({ equity: NaN, riskMode: 'percent', riskValue: 1, entry: 100, stop: 98 }), null);
	assert.equal(positionSize({ equity: 10000, riskMode: 'percent', riskValue: NaN, entry: 100, stop: 98 }), null);
});

// --- pnl ----------------------------------------------------------------

test('pnl: long win, no fees', () => {
	const r = pnl({ direction: 'long', entry: 100, exit: 110, shares: 50 });
	assert.ok(r);
	assert.equal(round(r.gross), 500);
	assert.equal(round(r.grossPct), 10);
	assert.equal(round(r.net), 500);
});

test('pnl: long loss', () => {
	const r = pnl({ direction: 'long', entry: 100, exit: 95, shares: 100 });
	assert.ok(r);
	assert.equal(round(r.gross), -500);
	assert.equal(round(r.grossPct), -5);
});

test('pnl: short win', () => {
	const r = pnl({ direction: 'short', entry: 100, exit: 90, shares: 10 });
	assert.ok(r);
	assert.equal(round(r.gross), 100);
	assert.equal(round(r.grossPct), 10);
});

test('pnl: with fees reduces net only', () => {
	const r = pnl({ direction: 'long', entry: 100, exit: 110, shares: 50, fees: 10 });
	assert.ok(r);
	assert.equal(round(r.gross), 500);
	assert.equal(round(r.net), 490);
	// Net % is the net result on the money invested: 490 / 5,000. The
	// calculator used to print the gross % (10.00%) on its "Net %" row.
	assert.equal(round(r.netPct), 9.8);
	assert.equal(round(r.grossPct), 10);
});

test('pnl: without fees the net and gross percentages agree', () => {
	const r = pnl({ direction: 'short', entry: 100, exit: 90, shares: 10 });
	assert.ok(r);
	assert.equal(round(r.netPct), round(r.grossPct));
});

test('pnl: invalid -> null', () => {
	assert.equal(pnl({ direction: 'long', entry: 0, exit: 110, shares: 50 }), null);
	assert.equal(pnl({ direction: 'long', entry: 100, exit: 110, shares: 0 }), null);
	assert.equal(pnl({ direction: 'long', entry: 100, exit: 110, shares: 50, fees: -5 }), null);
});

// --- riskReward ---------------------------------------------------------

test('riskReward: valid long', () => {
	const r = riskReward({ entry: 100, target: 110, stop: 95 });
	assert.ok(r);
	assert.equal(round(r.reward), 10);
	assert.equal(round(r.risk), 5);
	assert.equal(round(r.ratio), 2);
	assert.equal(round(r.toTargetPct), 10);
	assert.equal(round(r.toStopPct), -5);
});

test('riskReward: valid short', () => {
	const r = riskReward({ entry: 100, target: 90, stop: 105 });
	assert.ok(r);
	assert.equal(round(r.reward), -10);
	assert.equal(round(r.risk), -5);
	assert.equal(round(r.ratio), 2);
});

test('riskReward: target and stop on same side -> null', () => {
	assert.equal(riskReward({ entry: 100, target: 110, stop: 105 }), null);
	assert.equal(riskReward({ entry: 100, target: 90, stop: 95 }), null);
});

test('riskReward: target or stop equals entry -> null', () => {
	assert.equal(riskReward({ entry: 100, target: 100, stop: 95 }), null);
	assert.equal(riskReward({ entry: 100, target: 110, stop: 100 }), null);
});

test('riskReward: non-positive entry -> null', () => {
	assert.equal(riskReward({ entry: 0, target: 10, stop: 5 }), null);
});
