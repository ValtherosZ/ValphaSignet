/**
 * Time-range selector keys for the analytics view.
 * Mirrors broker-style range pickers; the `(app)` analytics page cycles these
 * across the equity + drawdown charts.
 */
export type RangeKey = 'mtd' | '1m' | '3m' | '6m' | 'ytd' | '1y' | 'all';

/** A dated equity / benchmark point used by the analytics chart layer. */
export interface DatedValue {
	date: Date;
	value: number;
}

/** Result of a peak-to-trough drawdown scan. */
export interface DrawdownResult {
	/** Largest peak-to-trough decline observed, as a negative fraction (e.g. -0.12 = -12%). */
	maxDrawdown: number;
	peakDate: Date | null;
	troughDate: Date | null;
	/** Date the series recovered to the prior peak, or null if still underwater. */
	recoveryDate: Date | null;
	/** Per-point drawdown series (always <= 0) for rendering the underwater chart. */
	series: DatedValue[];
}

/** Closed-trade aggregates backing the trade-stats table. */
export interface TradeStats {
	totalTrades: number;
	wins: number;
	losses: number;
	breakEven: number;
	/** Fraction of trades closed at a gain, in [0, 1]. */
	winRate: number;
	avgWin: number;
	avgLoss: number;
	/** Sum of wins / abs(sum of losses). >1 is profitable. */
	profitFactor: number;
	/** Expected P&L per trade = winRate * avgWin + lossRate * avgLoss. */
	expectancy: number;
	bestTrade: number;
	worstTrade: number;
	totalPnl: number;
}

/**
 * Portfolio-level performance snapshot for the selected range. All return
 * figures are fractions (0.10 = 10%); `null` when there isn't enough history
 * to compute (e.g. < 2 data points).
 *
 * NOTE: the equity series is built from net contributions + realized P&L only
 * (see `equity-series.ts`); mark-to-market of open positions is not included,
 * so these metrics describe *realized* performance.
 */
export interface PerformanceMetrics {
	totalReturn: number;
	totalReturnPct: number;
	/** Annualized growth rate of the cash-flow-adjusted growth index, or null when span < 1 year. */
	cagr: number | null;
	/** Annualized Sharpe ratio (rf = 0) over cash-flow-adjusted daily returns. */
	sharpe: number | null;
	/** Annualized std-dev of cash-flow-adjusted daily returns. */
	volatility: number | null;
	/**
	 * Cash-flow-adjusted period-over-period fractional returns (0.01 = +1%)
	 * the annualized figures above are computed from — deposits/withdrawals
	 * don't register as performance, and exact-zero weekend fillers are
	 * dropped. Exposed so the page can derive rolling sparklines (e.g. rolling
	 * 30-day Sharpe) without recomputing locally.
	 */
	dailyReturns: number[];
	/**
	 * Observations a year the annualized figures were scaled by (252 for a
	 * weekday series, up to 365.25 for a 7-day one).
	 */
	periodsPerYear: number;
	maxDrawdown: DrawdownResult;
	tradeStats: TradeStats;
	/** Period return of the benchmark series, or null if unavailable. */
	benchmarkReturn: number | null;
	/** Excess return vs benchmark (portfolio - benchmark). */
	alpha: number | null;
}
