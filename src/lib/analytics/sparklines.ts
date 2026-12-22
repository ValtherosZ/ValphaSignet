/**
 * Pure helpers that derive per-KPI sparkline series from existing analytics
 * inputs. Each returns a `number[]` suitable for {@link Sparkline.svelte} —
 * the strip renders last-N points, the sparkline component normalizes range.
 *
 * None of these trigger new queries; they transform data the page already
 * has (equity slice, drawdown series, daily returns, closed trades).
 */
import type { ClosedTrade } from '$lib/db/types';
import type { DatedValue } from './types';
// Explicit `.ts`: node --test imports this file directly (no bundler).
import { computeAdjustedSeries } from './metrics.ts';
import type { EquityPoint } from '$lib/charts/equity-series';

const TRADING_DAYS = 252;
const DAY_MS = 86_400_000;
const YEAR_MS = DAY_MS * 365.25;

/**
 * Cumulative return % from the start of the equity slice to each subsequent
 * point, on the cash-flow-adjusted growth index (`computeAdjustedSeries`) —
 * the same measure as the "Total Return" KPI, so the sparkline's last point
 * is the number shown next to it.
 *
 * Output is one entry per input point; the page typically slices the tail.
 */
export function equityToReturnSparkline(points: EquityPoint[]): number[] {
	if (points.length < 2) return [];
	const { index } = computeAdjustedSeries(points);
	return index.map((v) => (v / index[0] - 1) * 100);
}

/** Population standard deviation (matches the one metrics.ts uses). */
function stdDev(xs: number[]): number {
	if (xs.length === 0) return 0;
	const mean = xs.reduce((s, x) => s + x, 0) / xs.length;
	const variance = xs.reduce((s, x) => s + (x - mean) ** 2, 0) / xs.length;
	return Math.sqrt(variance);
}

function mean(xs: number[]): number {
	return xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;
}

/**
 * Rolling annualized Sharpe ratio across the daily-returns series. Window is
 * in observations; step is 1 so the sparkline is smooth. Returns one Sharpe
 * value per completed window; empty when there isn't enough data.
 *
 * `periodsPerYear` is the series' own observation count a year (see
 * `computeAdjustedSeries`) so the sparkline is scaled like the Sharpe KPI.
 *
 * Values outside the typical [-3, +5] band are clamped so a single outlier
 * window doesn't dominate the y-axis of the mini-chart.
 */
export function rollingSharpe(
	dailyReturns: number[],
	window = 30,
	periodsPerYear: number = TRADING_DAYS
): number[] {
	if (dailyReturns.length < window) return [];
	const out: number[] = [];
	for (let i = window - 1; i < dailyReturns.length; i++) {
		const slice = dailyReturns.slice(i - window + 1, i + 1);
		const sd = stdDev(slice);
		if (sd === 0) {
			out.push(0);
			continue;
		}
		const raw = (mean(slice) / sd) * Math.sqrt(periodsPerYear);
		out.push(Math.max(-3, Math.min(5, raw)));
	}
	return out;
}

/**
 * Drawdown series translated into the same units the KPI card shows (percent).
 * The source `DrawdownResult.series` already carries the per-point drawdown
 * as a negative fraction — we just project to a flat `number[]` (in %).
 */
export function drawdownSparkline(series: DatedValue[]): number[] {
	return series.map((p) => p.value * 100);
}

/**
 * Cumulative win-rate (%) after each closed trade, in chronological order.
 * Returns one value per trade (excluding the leading 0/0 baseline). The
 * sparkline shows whether the user's hit-rate is trending up or down.
 */
export function cumulativeWinRate(trades: { closed_at: string; pnl: number }[]): number[] {
	const sorted = [...trades].sort(
		(a, b) => new Date(a.closed_at).getTime() - new Date(b.closed_at).getTime()
	);
	const out: number[] = [];
	let wins = 0;
	for (let i = 0; i < sorted.length; i++) {
		if ((sorted[i].pnl ?? 0) > 0) wins++;
		out.push((wins / (i + 1)) * 100);
	}
	return out;
}

/**
 * Cumulative profit factor (gross wins / gross losses) after each closed
 * trade. The denominator starts at zero; once a losing trade closes the
 * ratio becomes meaningful. We track a running floor of 0.01 to avoid div/0
 * and clamp the visible range to [0, 5] so one early outsized winner can't
 * squash the rest of the curve to a flat line.
 */
export function cumulativeProfitFactor(trades: { closed_at: string; pnl: number }[]): number[] {
	const sorted = [...trades].sort(
		(a, b) => new Date(a.closed_at).getTime() - new Date(b.closed_at).getTime()
	);
	const out: number[] = [];
	let grossWin = 0;
	let grossLoss = 0;
	for (const t of sorted) {
		const pnl = t.pnl ?? 0;
		if (pnl > 0) grossWin += pnl;
		else if (pnl < 0) grossLoss += Math.abs(pnl);
		const denom = Math.max(0.01, grossLoss);
		out.push(Math.max(0, Math.min(5, grossWin / denom)));
	}
	return out;
}

/**
 * Rolling 1-year CAGR for each point in the equity slice that has ≥ 1 year
 * of preceding history. Earlier points (no baseline) are filled with `null`
 * so the sparkline component can skip them — the page filters nulls before
 * passing to the chart.
 *
 * Computed on the cash-flow-adjusted growth index (`computeAdjustedSeries`),
 * NOT raw equity — otherwise mid-period deposits would compound into a
 * wildly inflated "growth rate" (e.g. $1k + $1k/mo deposits at flat P&L
 * reads as ~+1180%/yr on raw equity, ~0% on the index).
 *
 * Mirrors `computeCagr` math: (end/start)^(1/years) - 1, expressed as %.
 *
 * The baseline of a trailing window is the NEAREST earlier point that is at
 * least `windowDays` old. The scan used to run forward from the first point
 * and stop at the first match, which is the OLDEST point that far back —
 * once a history passed a year that was always inception, so the "1Y CAGR"
 * line was really since-inception CAGR (a flat year after a +10% one still
 * showed 7.7%).
 */
export function rollingCagr(points: EquityPoint[], windowDays = 365): (number | null)[] {
	if (points.length < 2) return [];
	const { index } = computeAdjustedSeries(points);
	const out: (number | null)[] = [];
	const windowMs = windowDays * DAY_MS;
	// The baseline only ever moves forward as `i` does, so this is one pass.
	let baseline = 0;
	for (let i = 0; i < points.length; i++) {
		while (
			baseline + 1 < i &&
			points[i].date.getTime() - points[baseline + 1].date.getTime() >= windowMs
		) {
			baseline++;
		}
		const spanMs = points[i].date.getTime() - points[baseline].date.getTime();
		const baseValue = index[baseline];
		const years = spanMs / YEAR_MS;
		if (i === 0 || spanMs < windowMs || !(baseValue > 0) || years <= 0) {
			out.push(null);
			continue;
		}
		const raw = (Math.pow(index[i] / baseValue, 1 / years) - 1) * 100;
		out.push(Number.isFinite(raw) ? Math.max(-100, Math.min(500, raw)) : null);
	}
	return out;
}

/**
 * Tail-clamped slice helper. Mini-charts only need ~30 points to read shape;
 * more than that just adds noise at 24px tall. Always returns ≥2 points when
 * the input has ≥2, so the sparkline path is non-degenerate.
 */
export function tail(values: number[], n = 30): number[] {
	if (values.length <= n) return values;
	return values.slice(values.length - n);
}
