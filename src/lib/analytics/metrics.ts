import type { ClosedTrade } from '$lib/db/types';
import type { EquityPoint } from '$lib/charts/equity-series';
import type { DatedValue, DrawdownResult, PerformanceMetrics, TradeStats } from './types';

const DAY_MS = 86_400_000;
const TRADING_DAYS = 252;

/** Population standard deviation (full sample, not Bessel-corrected). */
function stdDev(xs: number[]): number {
	if (xs.length === 0) return 0;
	const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
	const variance = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length;
	return Math.sqrt(variance);
}

function mean(xs: number[]): number {
	return xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;
}

/** Cash-flow-adjusted return series derived from an equity curve. */
export interface AdjustedSeries {
	/**
	 * Per-day fractional returns (0.01 = +1%) with cash flows stripped out:
	 * deposits/withdrawals move capital, not performance. Exact-zero weekend
	 * points are dropped so √252 annualization isn't diluted by calendar
	 * filler (weekend days with real P&L stay).
	 */
	returns: number[];
	/**
	 * Chained growth-of-$1 index aligned 1:1 with the input points
	 * (`index[0] = 1`). Pure deposit/withdrawal days leave it unchanged, so
	 * CAGR / max-drawdown computed on it reflect trading performance only.
	 */
	index: number[];
}

/**
 * Convert an equity curve into cash-flow-adjusted daily returns plus a chained
 * growth index (simple-Dietz approximation).
 *
 * Raw `(equity_t − equity_{t−1}) / equity_{t−1}` is wrong for this series:
 * a $5k deposit into $10k equity would register as a +50% "daily return"
 * (poisoning Sharpe/volatility), and a withdrawal as a fake loss that records
 * a phantom max-drawdown. Instead each day's realized-P&L change is measured
 * against the end-of-day capital base:
 *
 *   r_t = ΔPnl_t / (prevEquity + dDeposits_t)
 *
 * A pure deposit moves numerator by 0 → r = 0; a withdrawal shrinks the base
 * instead of masquerading as a loss. Returns are clamped to ≥ −1 (realized
 * losses can exceed the base when equity crosses below zero) so the index
 * can never go negative or NaN.
 */
export function computeAdjustedSeries(points: EquityPoint[]): AdjustedSeries {
	const index: number[] = points.length > 0 ? [1] : [];
	const returns: number[] = [];
	for (let i = 1; i < points.length; i++) {
		const prev = points[i - 1];
		const cur = points[i];
		const dDep = cur.deposits - prev.deposits;
		const dPnl = cur.realizedPnl - prev.realizedPnl;
		// Guard non-finite inputs: a NaN/Infinity deposit or P&L delta would
		// otherwise poison the index (NaN propagates through every later point).
		const denom = prev.deposits + dDep + prev.realizedPnl;
		let r =
			Number.isFinite(denom) && denom > 0 && Number.isFinite(dPnl) ? dPnl / denom : 0;
		r = Math.max(-1, r);
		index.push(index[i - 1] * (1 + r));
		// Forward-filled weekend points carry no information (markets closed);
		// drop exact-zero weekend returns so √252 annualization isn't diluted.
		// UTC day-of-week keeps this deterministic across server timezones.
		const dow = cur.date.getUTCDay();
		if (!((dow === 0 || dow === 6) && r === 0)) returns.push(r);
	}
	return { returns, index };
}

/**
 * Peak-to-trough scan. Walks the value series tracking the running high-water
 * mark; for each point the drawdown is `(value - peak) / peak`. Returns the
 * worst observed decline plus dated context and the full underwater series.
 */
export function computeMaxDrawdown(points: DatedValue[]): DrawdownResult {
	const empty: DrawdownResult = {
		maxDrawdown: 0,
		peakDate: null,
		troughDate: null,
		recoveryDate: null,
		series: []
	};
	if (points.length === 0) return empty;

	let peak = points[0].value;
	let peakDate = points[0].date;
	let maxDd = 0;
	let maxDdPeakDate: Date | null = null;
	let maxDdTroughDate: Date | null = null;
	let troughDate: Date | null = null;
	let recovered = false;
	let recoveryDate: Date | null = null;

	const series: DatedValue[] = [];
	for (const p of points) {
		if (p.value >= peak) {
			peak = p.value;
			peakDate = p.date;
			if (troughDate !== null && !recovered) {
				recovered = true;
				recoveryDate = p.date;
			}
		}
		// Clamp to -1 (i.e. -100%): when equity crosses below zero (realized
		// losses exceeding cumulative deposits), the raw (value-peak)/peak ratio
		// can blow past -100% (e.g. -10020%). A drawdown worse than -100% is
		// meaningless, so cap it at a total-loss-of-peak.
		const raw = peak > 0 ? (p.value - peak) / peak : 0;
		const dd = Math.max(-1, raw);
		series.push({ date: p.date, value: dd });
		if (dd < maxDd) {
			maxDd = dd;
			maxDdPeakDate = peakDate;
			maxDdTroughDate = p.date;
			troughDate = p.date;
			recovered = false;
			recoveryDate = null;
		}
	}

	return {
		maxDrawdown: maxDd,
		peakDate: maxDdPeakDate,
		troughDate: maxDdTroughDate,
		recoveryDate,
		series
	};
}

/**
 * Annualized Sharpe ratio (rf = 0): mean(daily returns) / std * sqrt(252).
 * Returns null when the series is too short or has zero variance to avoid
 * dividing by zero.
 */
export function computeSharpe(dailyReturns: number[]): number | null {
	if (dailyReturns.length < 2) return null;
	const sd = stdDev(dailyReturns);
	if (sd === 0) return null;
	const result = (mean(dailyReturns) / sd) * Math.sqrt(TRADING_DAYS);
	// Guard NaN: a NaN stddev slips past `sd === 0` (NaN === 0 is false).
	return Number.isFinite(result) ? result : null;
}

/** Annualized volatility = std-dev of daily returns * sqrt(252). */
export function computeVolatility(dailyReturns: number[]): number | null {
	if (dailyReturns.length < 2) return null;
	const result = stdDev(dailyReturns) * Math.sqrt(TRADING_DAYS);
	return Number.isFinite(result) ? result : null;
}

/**
 * Compound annual growth rate between two equity values over `spanMs`.
 * (end/start)^(1/years) - 1. Returns null when span < 1 year or start <= 0.
 *
 * CAGR is only meaningful for histories of at least a year — for shorter
 * spans the exponent (1/years) blows up and turns a modest return into an
 * astronomical annualized figure (e.g. +1269% over a week → 1e19%/yr). We
 * therefore refuse to compute it below the one-year threshold and let the
 * UI render "—" instead of a misleading number.
 */
export function computeCagr(startValue: number, endValue: number, spanMs: number): number | null {
	const YEAR_MS = DAY_MS * 365.25;
	// `startValue <= 0` alone misses NaN (NaN <= 0 is false), so guard finite
	// explicitly — a NaN start/end would otherwise yield NaN (not null).
	if (
		spanMs < YEAR_MS ||
		!Number.isFinite(startValue) ||
		!Number.isFinite(endValue) ||
		startValue <= 0
	)
		return null;
	const years = spanMs / YEAR_MS;
	const result = Math.pow(endValue / startValue, 1 / years) - 1;
	return Number.isFinite(result) ? result : null;
}

/**
 * Total realized return over a period.
 *
 * `totalReturn` (dollars) = growth in realized P&L across the window
 * (`lastPnl - firstPnl`); cash deposits/withdrawals are NOT returns, they're
 * the capital base, so they're excluded from the numerator.
 *
 * `totalReturnPct` = `totalReturn / lastDeposits` where `lastDeposits` is the
 * cumulative *net* contributions (deposits − withdrawals) as of the final
 * point. This matches the user's mental model — "how much I made on the money
 * I've actually put in" — and is robust to mid-period deposits which broke the
 * old `lastValue / firstValue - 1` ratio (a small first-deposit day inflated
 * the percentage by 100x+).
 *
 * Returns zero for empty/short series or when no capital has been deployed.
 */
export function computeReturns(points: EquityPoint[]): {
	totalReturn: number;
	totalReturnPct: number;
} {
	if (points.length < 2) return { totalReturn: 0, totalReturnPct: 0 };
	const first = points[0];
	const last = points[points.length - 1];
	const totalReturn = last.realizedPnl - first.realizedPnl;
	const totalReturnPct = last.deposits > 0 ? totalReturn / last.deposits : 0;
	return { totalReturn, totalReturnPct };
}

/** Aggregate closed trades into win-rate, profit factor, expectancy, etc. */
export function computeTradeStats(trades: readonly { pnl: number }[]): TradeStats {
	const stats: TradeStats = {
		totalTrades: trades.length,
		wins: 0,
		losses: 0,
		breakEven: 0,
		winRate: 0,
		avgWin: 0,
		avgLoss: 0,
		profitFactor: 0,
		expectancy: 0,
		bestTrade: 0,
		worstTrade: 0,
		totalPnl: 0
	};
	if (trades.length === 0) return stats;

	let grossWin = 0;
	let grossLoss = 0;
	for (const t of trades) {
		const pnl = t.pnl ?? 0;
		stats.totalPnl += pnl;
		if (pnl > 0) {
			stats.wins++;
			grossWin += pnl;
		} else if (pnl < 0) {
			stats.losses++;
			grossLoss += Math.abs(pnl);
		} else {
			stats.breakEven++;
		}
		if (pnl > stats.bestTrade) stats.bestTrade = pnl;
		if (pnl < stats.worstTrade) stats.worstTrade = pnl;
	}

	stats.winRate = trades.length > 0 ? stats.wins / trades.length : 0;
	stats.avgWin = stats.wins > 0 ? grossWin / stats.wins : 0;
	stats.avgLoss = stats.losses > 0 ? grossLoss / stats.losses : 0;
	stats.profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
	const lossRate = 1 - stats.winRate;
	stats.expectancy = stats.winRate * stats.avgWin - lossRate * stats.avgLoss;
	return stats;
}

/** Excess return of portfolio over benchmark for the same period. */
export function computeBenchmarkRelative(
	portfolioReturn: number,
	benchmarkReturn: number | null
): number | null {
	if (benchmarkReturn === null) return null;
	return portfolioReturn - benchmarkReturn;
}

/**
 * Bundle every metric the analytics page renders from an equity series
 * (deposits + realized P&L per day) + closed-trade list + (optional) benchmark
 * period return.
 *
 * Accepts `EquityPoint[]` rather than a flat `DatedValue[]` so `computeReturns`
 * can divide by total deposits instead of the (often tiny) first-day equity —
 * see that function's doc for why this matters. Sharpe, volatility, CAGR and
 * max drawdown are computed on the cash-flow-adjusted return/index series from
 * {@link computeAdjustedSeries} so deposits and withdrawals don't register as
 * performance; only `computeReturns`' dollar/percent figures intentionally use
 * the raw capital base.
 */
export function computePerformance(
	equityPoints: EquityPoint[],
	trades: readonly { pnl: number }[],
	benchmarkReturn: number | null
): PerformanceMetrics {
	const { returns, index } = computeAdjustedSeries(equityPoints);
	const datedIndex: DatedValue[] = equityPoints.map((p, i) => ({
		date: p.date,
		value: index[i]
	}));
	const dd = computeMaxDrawdown(datedIndex);
	const { totalReturn, totalReturnPct } = computeReturns(equityPoints);
	const spanMs =
		equityPoints.length >= 2
			? equityPoints[equityPoints.length - 1].date.getTime() - equityPoints[0].date.getTime()
			: 0;
	const startVal = index.length > 0 ? index[0] : 0;
	const endVal = index.length > 0 ? index[index.length - 1] : 0;

	return {
		totalReturn,
		totalReturnPct,
		cagr: computeCagr(startVal, endVal, spanMs),
		sharpe: computeSharpe(returns),
		volatility: computeVolatility(returns),
		dailyReturns: returns,
		maxDrawdown: dd,
		tradeStats: computeTradeStats(trades),
		benchmarkReturn,
		alpha: computeBenchmarkRelative(totalReturnPct, benchmarkReturn)
	};
}
