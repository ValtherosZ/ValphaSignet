import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	computeMaxDrawdown,
	computeCagr,
	computeReturns,
	computeTradeStats,
	computeSharpe,
	computePeriodReturns
} from './metrics.ts';
import { groupBySymbol, bestAndWorst, divergingRadius } from './by-symbol.ts';
import type { ClosedTrade } from '$lib/db/types';
import type { DatedValue } from './types.ts';
import type { EquityPoint } from '$lib/charts/equity-series.ts';

const day = (n: number): Date => new Date(2024, 0, 1 + n);

/** Build an EquityPoint series from (deposits, pnl) tuples for compactness. */
const pts = (rows: Array<[number, number, number]>): EquityPoint[] =>
	rows.map(([d, deposits, pnl]) => ({
		date: day(d),
		deposits,
		realizedPnl: pnl
	}));

test('computeMaxDrawdown clamps at -100% when equity crosses below zero', () => {
	// Equity: 10 -> 5 -> -1000 (huge loss past zero). Old code returned -10020%.
	// With the clamp, the worst point must never be more negative than -1.
	const points: DatedValue[] = [
		{ date: day(0), value: 10 },
		{ date: day(1), value: 5 },
		{ date: day(2), value: -1000 }
	];
	const dd = computeMaxDrawdown(points);
	assert.ok(dd.maxDrawdown >= -1, `expected >= -1, got ${dd.maxDrawdown}`);
	assert.equal(dd.maxDrawdown, -1, 'should clamp fully-below-zero to -1 (total loss)');
	// The underwater series should also respect the clamp.
	for (const p of dd.series) {
		assert.ok(p.value >= -1, `series point ${p.value} below -1`);
	}
});

test('computeMaxDrawdown reports a normal peak-to-trough correctly', () => {
	const points: DatedValue[] = [
		{ date: day(0), value: 100 },
		{ date: day(1), value: 120 },
		{ date: day(2), value: 90 },
		{ date: day(3), value: 110 }
	];
	const dd = computeMaxDrawdown(points);
	// Peak 120 -> trough 90 = (90-120)/120 = -25%
	assert.ok(Math.abs(dd.maxDrawdown - (90 - 120) / 120) < 1e-9);
});

test('computeCagr returns null for sub-year histories (no more 1e19%)', () => {
	// 7-day span, 1269% return — old code produced ~1e19%.
	const spanMs = 7 * 86_400_000;
	assert.equal(computeCagr(13.6, 186.6, spanMs), null);
	// 30 days still null
	assert.equal(computeCagr(100, 200, 30 * 86_400_000), null);
	// exactly 365 days still null (threshold is 365.25 astronomical year)
	assert.equal(computeCagr(100, 200, 365 * 86_400_000), null);
	// 400 days (> 1 year): computed and sane
	const overYear = 400 * 86_400_000;
	const cagr = computeCagr(100, 200, overYear);
	assert.ok(cagr !== null && cagr > 0 && cagr < 2, `cagr=${cagr}`);
});

test('computeCagr guards non-positive start', () => {
	const overYear = 400 * 86_400_000;
	assert.equal(computeCagr(0, 100, overYear), null);
	assert.equal(computeCagr(-5, 100, overYear), null);
});

test('computeReturns divides by total deposits (not first-day equity)', () => {
	// Reproduces the user's +1269% bug: $13.6 first deposit, then $100 more,
	// ending at $186.6 equity. The old `last/first - 1` ratio saw a ~1270%
	// return because it divided growth by the tiny $13.6 base. Correct math:
	// pnl grew $50 on $113.6 deployed → ~44%.
	const r = computeReturns(
		pts([
			[0, 13.6, 0], // first day: $13.6 deposited, no P&L yet
			[1, 13.6, 0],
			[2, 113.6, 0], // $100 added mid-period
			[3, 113.6, 50] // $50 realized gain
		])
	);
	assert.equal(r.totalReturn, 50, 'dollar return = pnl growth only');
	assert.ok(
		Math.abs(r.totalReturnPct - 50 / 113.6) < 1e-9,
		`expected ${50 / 113.6}, got ${r.totalReturnPct}`
	);
});

test('computeReturns handles withdrawals (net contributions shrink)', () => {
	// $200 in, $100 withdrawn → net $100 deployed. $30 of P&L on $100 = 30%.
	const r = computeReturns(
		pts([
			[0, 200, 0],
			[1, 100, 30]
		])
	);
	assert.equal(r.totalReturn, 30);
	assert.ok(Math.abs(r.totalReturnPct - 0.3) < 1e-9);
});

test('computeReturns returns 0 when no capital deployed', () => {
	const r = computeReturns(
		pts([
			[0, 0, 0],
			[1, 0, 0]
		])
	);
	assert.equal(r.totalReturn, 0);
	assert.equal(r.totalReturnPct, 0);
});

test('computeTradeStats: 4W / 1L aggregates correctly', () => {
	const trades: ClosedTrade[] = [
		{ symbol: 'A', pnl: 50, closed_at: '2024-01-01' } as ClosedTrade,
		{ symbol: 'A', pnl: 30, closed_at: '2024-01-02' } as ClosedTrade,
		{ symbol: 'B', pnl: 20, closed_at: '2024-01-03' } as ClosedTrade,
		{ symbol: 'C', pnl: 10, closed_at: '2024-01-04' } as ClosedTrade,
		{ symbol: 'D', pnl: -40, closed_at: '2024-01-05' } as ClosedTrade
	];
	const s = computeTradeStats(trades);
	assert.equal(s.totalTrades, 5);
	assert.equal(s.wins, 4);
	assert.equal(s.losses, 1);
	assert.equal(s.winRate, 0.8);
	assert.equal(s.profitFactor, (50 + 30 + 20 + 10) / 40);
});

test('groupBySymbol aggregates by ticker and sorts by |pnl|', () => {
	const trades: ClosedTrade[] = [
		{ symbol: 'AAPL', pnl: 45, closed_at: '2024-01-01' } as ClosedTrade,
		{ symbol: 'AAPL', pnl: -10, closed_at: '2024-01-02' } as ClosedTrade,
		{ symbol: 'TSLA', pnl: -20, closed_at: '2024-01-03' } as ClosedTrade,
		{ symbol: 'MSFT', pnl: 5, closed_at: '2024-01-04' } as ClosedTrade
	];
	const stats = groupBySymbol(trades);
	assert.equal(stats.length, 3);
	// AAPL net +35 should rank first by |pnl|
	assert.equal(stats[0].symbol, 'AAPL');
	assert.equal(stats[0].pnl, 35);
	assert.equal(stats[0].tradeCount, 2);
	assert.equal(stats[0].winRate, 0.5);
	// TSLA |−20| > MSFT |5|
	assert.equal(stats[1].symbol, 'TSLA');
});

test('bestAndWorst picks extremes', () => {
	const stats = groupBySymbol([
		{ symbol: 'A', pnl: 45, closed_at: '2024-01-01' } as ClosedTrade,
		{ symbol: 'B', pnl: -20, closed_at: '2024-01-02' } as ClosedTrade,
		{ symbol: 'C', pnl: 5, closed_at: '2024-01-03' } as ClosedTrade
	]);
	const { best, worst } = bestAndWorst(stats);
	assert.equal(best?.symbol, 'A');
	assert.equal(worst?.symbol, 'B');
});

test('divergingRadius: 0.5 at breakeven, 1.0 at max profit, 0.0 at max loss', () => {
	const maxAbs = 100;
	assert.equal(divergingRadius(0, maxAbs), 0.5);
	assert.equal(divergingRadius(100, maxAbs), 1.0);
	assert.equal(divergingRadius(-100, maxAbs), 0.0);
	assert.equal(divergingRadius(50, maxAbs), 0.75);
	assert.equal(divergingRadius(-50, maxAbs), 0.25);
	// degenerate: maxAbs <= 0 -> breakeven ring
	assert.equal(divergingRadius(5, 0), 0.5);
});

// --- NaN hardening (prevents "NaN%" / misleading "∞" leaking into KPIs) -----

test('computePeriodReturns skips non-finite and zero-base values', () => {
	// NaN/Infinity in the equity series must not poison dailyReturns, and a
	// zero base (prev === 0) is skipped to avoid divide-by-zero.
	const r = computePeriodReturns([NaN, 100, 110, Infinity, 0, 121]);
	// Only the clean 100->110 transition survives:
	//   NaN->100 skip, 100->110 push (0.1), 110->Infinity skip,
	//   Infinity->0 skip, 0->121 skip (zero base).
	assert.equal(r.length, 1);
	assert.ok(Math.abs(r[0] - 0.1) < 1e-9);
});

test('computeSharpe returns null (not NaN) for NaN-poisoned returns', () => {
	// Before the fix, NaN stddev slipped past `sd === 0` and returned NaN,
	// which the UI rendered as a misleading "∞".
	assert.equal(computeSharpe([NaN, NaN, NaN]), null);
	assert.equal(computeSharpe([Infinity, Infinity]), null);
	// A real series still computes a finite ratio.
	const sane = computeSharpe([0.01, -0.005, 0.02, 0.0, -0.01, 0.015]);
	assert.equal(typeof sane, 'number');
	assert.ok(Number.isFinite(sane as number));
});

test('computeCagr returns null for non-finite start/end (not NaN)', () => {
	const overYear = 400 * 86_400_000;
	assert.equal(computeCagr(NaN, 200, overYear), null);
	assert.equal(computeCagr(100, NaN, overYear), null);
	assert.equal(computeCagr(Infinity, 200, overYear), null);
});
