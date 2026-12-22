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

/** A 7-day market (crypto) has this many daily observations a year. */
const CALENDAR_DAYS = 365.25;

/**
 * Annualization factor implied by the series' own cadence: what share of its
 * returns fall on a weekend.
 *
 *   none (weekday series, weekend fillers dropped)  → 252, the convention
 *   2 in 7 (crypto, real weekend P&L)               → 365.25
 *   linear in between
 *
 * Sharpe and volatility scale with its square root, so a 7-day series that
 * was annualized with 252 understated Sharpe by ~17% and volatility by ~8%.
 * Counted per observation (not as a ratio over the span) so a weekday series
 * lands on exactly 252 regardless of where the span starts or ends. Spans
 * under two weeks hold too few weekends to tell the two apart: 252.
 */
function observationPeriodsPerYear(returns: number, weekendReturns: number, spanDays: number): number {
	if (returns < 2 || !(spanDays >= 14)) return TRADING_DAYS;
	const perWeek = 5 + (7 * weekendReturns) / returns;
	return TRADING_DAYS + ((perWeek - 5) * (CALENDAR_DAYS - TRADING_DAYS)) / 2;
}

/** Cash-flow-adjusted return series derived from an equity curve. */
export interface AdjustedSeries {
	/**
	 * Per-day fractional returns (0.01 = +1%) with cash flows stripped out:
	 * deposits/withdrawals move capital, not performance. Exact-zero weekend
	 * points are dropped so the annualization isn't diluted by calendar
	 * filler (weekend days with real P&L stay).
	 */
	returns: number[];
	/**
	 * Chained growth-of-$1 index aligned 1:1 with the input points
	 * (`index[0] = 1`). Pure deposit/withdrawal days leave it unchanged, so
	 * CAGR / max-drawdown computed on it reflect trading performance only.
	 */
	index: number[];
	/** Observations a year implied by the series' cadence — see `observationPeriodsPerYear`. */
	periodsPerYear: number;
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
	// The most recent capital level that was positive. When today's base is
	// zero or negative (everything withdrawn, or losses past the deposits) a
	// percentage has no natural denominator; the last positive one is the
	// nearest honest scale. The day's P&L used to be forced to 0 here, so a
	// real loss vanished from Sharpe, volatility and drawdown.
	let lastPositiveBase = 0;
	let weekendReturns = 0;
	for (let i = 1; i < points.length; i++) {
		const prev = points[i - 1];
		const cur = points[i];
		const dDep = cur.deposits - prev.deposits;
		const dPnl = cur.realizedPnl - prev.realizedPnl;
		// Guard non-finite inputs: a NaN/Infinity deposit or P&L delta would
		// otherwise poison the index (NaN propagates through every later point).
		const prevEquity = prev.deposits + prev.realizedPnl;
		if (Number.isFinite(prevEquity) && prevEquity > 0) lastPositiveBase = prevEquity;
		const base = prevEquity + dDep;
		let r = 0;
		if (Number.isFinite(dPnl)) {
			if (Number.isFinite(base) && base > 0) {
				r = dPnl / base;
				lastPositiveBase = base;
			} else if (lastPositiveBase > 0) {
				r = dPnl / lastPositiveBase;
			}
		}
		r = Math.max(-1, r);
		index.push(index[i - 1] * (1 + r));
		// Forward-filled weekend points carry no information (markets closed);
		// drop exact-zero weekend returns so the annualization isn't diluted.
		// UTC day-of-week keeps this deterministic across server timezones.
		const dow = cur.date.getUTCDay();
		const weekend = dow === 0 || dow === 6;
		if (!(weekend && r === 0)) returns.push(r);
		if (weekend && r !== 0) weekendReturns++;
	}
	const spanDays =
		points.length > 1 ? (points[points.length - 1].date.getTime() - points[0].date.getTime()) / DAY_MS : 0;
	return {
		returns,
		index,
		periodsPerYear: observationPeriodsPerYear(returns.length, weekendReturns, spanDays)
	};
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
 * Annualized Sharpe ratio (rf = 0): mean(daily returns) / std * sqrt(periods).
 * Returns null when the series is too short or has zero variance to avoid
 * dividing by zero.
 *
 * `periodsPerYear` is the series' observation count a year (252 for a weekday
 * series, 365.25 for a 7-day one — see `computeAdjustedSeries`). Annualizing a
 * 7-day series with 252 understated Sharpe by ~17%.
 */
export function computeSharpe(dailyReturns: number[], periodsPerYear: number = TRADING_DAYS): number | null {
	if (dailyReturns.length < 2) return null;
	const sd = stdDev(dailyReturns);
	if (sd === 0) return null;
	const periods = Number.isFinite(periodsPerYear) && periodsPerYear > 0 ? periodsPerYear : TRADING_DAYS;
	const result = (mean(dailyReturns) / sd) * Math.sqrt(periods);
	// Guard NaN: a NaN stddev slips past `sd === 0` (NaN === 0 is false).
	return Number.isFinite(result) ? result : null;
}

/** Annualized volatility = std-dev of daily returns * sqrt(periodsPerYear). */
export function computeVolatility(dailyReturns: number[], periodsPerYear: number = TRADING_DAYS): number | null {
	if (dailyReturns.length < 2) return null;
	const periods = Number.isFinite(periodsPerYear) && periodsPerYear > 0 ? periodsPerYear : TRADING_DAYS;
	const result = stdDev(dailyReturns) * Math.sqrt(periods);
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
 * Return over a period.
 *
 * `totalReturn` (dollars) = growth in realized P&L across the window
 * (`lastPnl - firstPnl`); cash deposits/withdrawals are NOT returns, they're
 * the capital base, so they're excluded from the numerator.
 *
 * `totalReturnPct` = the cash-flow-adjusted (time-weighted) return of the
 * window: `index_end / index_start - 1` on the growth index from
 * `computeAdjustedSeries`. It is the measure CAGR, drawdown, Sharpe and the
 * "Growth of 100" chart are built on, and the one a benchmark's price return
 * is comparable with.
 *
 * It used to be `totalReturn / lifetime net deposits`. The two agree when the
 * money went in first and the P&L came after, but the old figure was wrong
 * whenever cash moved mid-history: a range slice divided one month's P&L by
 * deposits made years earlier (a +10% month on $10k read as +1% for someone
 * with $100k of lifetime deposits), and a user who had withdrawn everything
 * was shown 0% for real gains.
 *
 * Returns zero for empty/short series.
 */
export function computeReturns(points: EquityPoint[]): {
	totalReturn: number;
	totalReturnPct: number;
} {
	if (points.length < 2) return { totalReturn: 0, totalReturnPct: 0 };
	const first = points[0];
	const last = points[points.length - 1];
	const totalReturn = last.realizedPnl - first.realizedPnl;
	const { index } = computeAdjustedSeries(points);
	const start = index[0];
	const end = index[index.length - 1];
	const totalReturnPct = start > 0 && Number.isFinite(end) ? end / start - 1 : 0;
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

	// Seed both extremes with the first trade. Starting from 0 kept "Best
	// trade" at $0 on an all-losing book (and "Worst trade" at $0 on an
	// all-winning one) — the card showed $0 instead of the real extreme.
	stats.bestTrade = trades[0].pnl ?? 0;
	stats.worstTrade = stats.bestTrade;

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
 * Accepts `EquityPoint[]` so every figure can be derived from the same
 * cash-flow-adjusted return/index series of {@link computeAdjustedSeries}:
 * deposits and withdrawals never register as performance in the return %,
 * Sharpe, volatility, CAGR or max drawdown. Only the dollar `totalReturn` is
 * a raw P&L sum.
 */
export function computePerformance(
	equityPoints: EquityPoint[],
	trades: readonly { pnl: number }[],
	benchmarkReturn: number | null
): PerformanceMetrics {
	const { returns, index, periodsPerYear } = computeAdjustedSeries(equityPoints);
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
		sharpe: computeSharpe(returns, periodsPerYear),
		volatility: computeVolatility(returns, periodsPerYear),
		dailyReturns: returns,
		periodsPerYear,
		maxDrawdown: dd,
		tradeStats: computeTradeStats(trades),
		benchmarkReturn,
		// Like for like: both sides are now cash-flow-adjusted period returns
		// of a rebased series (the index below, SPY's price above). Alpha used
		// to subtract SPY's return from "P&L / lifetime deposits".
		alpha: computeBenchmarkRelative(totalReturnPct, benchmarkReturn)
	};
}
