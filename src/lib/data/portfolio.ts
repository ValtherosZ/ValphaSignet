/**
 * Illustrative portfolio used across the landing mock UI.
 *
 * Every figure below is internally consistent: market value = qty * last,
 * open P&L = market value - (qty * cost basis), and the totals are the sums
 * of the rows. Nothing here is live market data and every surface that
 * renders it is labelled as illustrative.
 */

export interface Position {
	symbol: string;
	name: string;
	market: 'Stock' | 'ETF' | 'Crypto';
	qty: number;
	costBasis: number;
	last: number;
	dayPct: number;
	value: number;
	openPnl: number;
	weight: number;
	spark: number[];
}

export const positions: Position[] = [
	{
		symbol: 'NVDA',
		name: 'NVIDIA Corp',
		market: 'Stock',
		qty: 120,
		costBasis: 96.4,
		last: 178.42,
		dayPct: 4.21,
		value: 21410.4,
		openPnl: 9842.4,
		weight: 15.5,
		spark: [
			168.9, 169.4, 167.8, 170.2, 171.2, 170.6, 172.9, 174.1, 173.4, 175.8,
			177.2, 178.42,
		],
	},
	{
		symbol: 'BTC',
		name: 'Bitcoin',
		market: 'Crypto',
		qty: 0.42,
		costBasis: 61200,
		last: 94310,
		dayPct: 2.05,
		value: 39610.2,
		openPnl: 13906.2,
		weight: 28.8,
		spark: [
			90120, 91340, 90880, 92010, 92415, 91760, 92890, 93420, 93010, 93880,
			94120, 94310,
		],
	},
	{
		symbol: 'VOO',
		name: 'Vanguard S&P 500 ETF',
		market: 'ETF',
		qty: 40,
		costBasis: 512.3,
		last: 566.18,
		dayPct: 0.31,
		value: 22647.2,
		openPnl: 2155.2,
		weight: 16.4,
		spark: [
			558.9, 560.2, 559.4, 561.8, 564.4, 563.1, 564.9, 565.2, 564.8, 565.6,
			566.0, 566.18,
		],
	},
	{
		symbol: 'AAPL',
		name: 'Apple Inc',
		market: 'Stock',
		qty: 85,
		costBasis: 214.8,
		last: 231.05,
		dayPct: 0.62,
		value: 19639.25,
		openPnl: 1381.25,
		weight: 14.3,
		spark: [
			226.4, 227.1, 226.8, 228.3, 229.6, 229.1, 230.0, 230.4, 229.9, 230.6,
			230.9, 231.05,
		],
	},
	{
		symbol: 'TSM',
		name: 'Taiwan Semiconductor',
		market: 'Stock',
		qty: 60,
		costBasis: 168.1,
		last: 204.77,
		dayPct: -1.14,
		value: 12286.2,
		openPnl: 2200.2,
		weight: 8.9,
		spark: [
			209.8, 210.4, 209.1, 208.2, 207.1, 207.9, 206.4, 205.8, 206.2, 205.1,
			204.9, 204.77,
		],
	},
	{
		symbol: 'ASML',
		name: 'ASML Holding',
		market: 'Stock',
		qty: 15,
		costBasis: 690.0,
		last: 742.6,
		dayPct: 1.42,
		value: 11139.0,
		openPnl: 789.0,
		weight: 8.1,
		spark: [
			728.4, 730.1, 729.6, 732.2, 734.8, 733.9, 736.4, 738.2, 737.6, 740.1,
			741.8, 742.6,
		],
	},
	{
		symbol: 'ETH',
		name: 'Ethereum',
		market: 'Crypto',
		qty: 3.5,
		costBasis: 2980,
		last: 3142,
		dayPct: -0.88,
		value: 10997.0,
		openPnl: 567.0,
		weight: 8.0,
		spark: [
			3188, 3196, 3181, 3174, 3170, 3162, 3168, 3155, 3149, 3158, 3146, 3142,
		],
	},
];

export const totals = {
	value: 137729.25,
	dayChange: 1768.5,
	dayPct: 1.3,
	openPnl: 30841.25,
	openPnlPct: 28.85,
	costBasis: 106888.0,
};

export interface AlertRule {
	symbol: string;
	kind: 'Price target' | 'RSI' | 'Big move';
	condition: string;
	reading: string;
	state: 'triggered' | 'armed';
	channels: string[];
	firedAt?: string;
}

export const alertRules: AlertRule[] = [
	{
		symbol: 'NVDA',
		kind: 'Price target',
		condition: 'Last ≥ 178.00',
		reading: '178.42',
		state: 'triggered',
		channels: ['LINE', 'Email'],
		firedAt: '14:32',
	},
	{
		symbol: 'TSM',
		kind: 'RSI',
		condition: 'RSI(14) ≤ 30',
		reading: '34.8',
		state: 'armed',
		channels: ['LINE'],
	},
	{
		symbol: 'BTC',
		kind: 'Big move',
		condition: '±3.0% in 60 min',
		reading: '+1.1%',
		state: 'armed',
		channels: ['LINE', 'In-app'],
	},
	{
		symbol: 'VOO',
		kind: 'Price target',
		condition: 'Last ≤ 540.00',
		reading: '566.18',
		state: 'armed',
		channels: ['Email'],
	},
	{
		symbol: 'ETH',
		kind: 'RSI',
		condition: 'RSI(14) ≥ 70',
		reading: '58.1',
		state: 'armed',
		channels: ['In-app'],
	},
];

export interface Trade {
	date: string;
	time: string;
	side: 'Buy' | 'Sell';
	symbol: string;
	qty: string;
	price: string;
	realized: number | null;
}

export const trades: Trade[] = [
	{
		date: '12 Aug',
		time: '09:41',
		side: 'Sell',
		symbol: 'BTC',
		qty: '0.08',
		price: '93,880.00',
		realized: 2614.4,
	},
	{
		date: '07 Aug',
		time: '14:03',
		side: 'Buy',
		symbol: 'NVDA',
		qty: '20',
		price: '171.60',
		realized: null,
	},
	{
		date: '29 Jul',
		time: '10:15',
		side: 'Buy',
		symbol: 'ASML',
		qty: '5',
		price: '728.40',
		realized: null,
	},
	{
		date: '21 Jul',
		time: '15:52',
		side: 'Sell',
		symbol: 'TSM',
		qty: '15',
		price: '199.05',
		realized: 464.25,
	},
	{
		date: '14 Jul',
		time: '11:08',
		side: 'Buy',
		symbol: 'VOO',
		qty: '10',
		price: '558.90',
		realized: null,
	},
];

export const performance = [
	{ label: 'Return', value: '+28.9%', note: 'Since 2 Jan 2026' },
	{ label: 'vs S&P 500', value: '+9.4 pp', note: 'Benchmark +19.5%' },
	{ label: 'Sharpe', value: '1.42', note: 'Daily, annualised' },
	{ label: 'Max drawdown', value: '−18.6%', note: '14 Mar — 21 Apr' },
	{ label: 'Win rate', value: '61%', note: '38 of 62 closed' },
	{ label: 'Avg hold', value: '46 d', note: 'Closed positions' },
];

/** Portfolio equity curve against the benchmark, indexed to 100 at 2 Jan. */
export const equityCurve = [
	100, 103.4, 101.2, 107.8, 112.4, 108.1, 96.6, 92.7, 99.4, 106.2, 111.8, 109.3,
	114.6, 119.2, 116.4, 122.8, 126.1, 124.4, 128.9,
];
export const benchmarkCurve = [
	100, 101.8, 100.4, 103.6, 106.2, 104.1, 98.8, 96.4, 100.2, 103.8, 107.1,
	105.9, 109.4, 112.6, 111.2, 114.8, 117.4, 116.2, 119.5,
];
export const curveMonths = ['Jan', 'Mar', 'May', 'Jul', 'Aug'];

/**
 * Daily candles for the hero chart — 32 sessions ending 14 Aug 2026.
 *
 * The series is built to tell the alert's story: a rally into 176, a pullback
 * to 163, a base, then a breakout session that clears the 178.00 target the
 * user had armed. Session 31 closes at 171.21 so the final candle's rise to
 * 178.42 is exactly the +4.21% day quoted everywhere else on the page.
 * Volume in millions. Illustrative, like everything else here.
 */
export interface Candle {
	o: number;
	h: number;
	l: number;
	c: number;
	v: number;
}

export const nvdaCandles: Candle[] = [
	{ o: 151.2, h: 153.1, l: 150.6, c: 152.1, v: 41.2 },
	{ o: 152.4, h: 154.6, l: 152.0, c: 153.8, v: 38.7 },
	{ o: 153.6, h: 154.1, l: 150.8, c: 151.4, v: 44.9 },
	{ o: 151.8, h: 155.4, l: 151.3, c: 154.9, v: 47.3 },
	{ o: 155.1, h: 157.9, l: 154.6, c: 157.2, v: 39.8 },
	{ o: 157.0, h: 157.6, l: 155.3, c: 156.1, v: 33.4 },
	{ o: 156.4, h: 159.8, l: 156.1, c: 159.4, v: 42.6 },
	{ o: 159.7, h: 162.4, l: 159.2, c: 161.8, v: 45.1 },
	{ o: 161.6, h: 162.1, l: 159.6, c: 160.2, v: 36.2 },
	{ o: 160.6, h: 163.9, l: 160.3, c: 163.5, v: 40.8 },
	{ o: 163.8, h: 166.7, l: 163.4, c: 166.1, v: 48.5 },
	{ o: 166.0, h: 166.4, l: 164.1, c: 164.8, v: 35.9 },
	{ o: 165.1, h: 168.8, l: 164.9, c: 168.3, v: 51.2 },
	{ o: 168.6, h: 171.4, l: 168.2, c: 170.9, v: 53.6 },
	{ o: 171.1, h: 173.0, l: 170.4, c: 172.6, v: 46.7 },
	{ o: 172.8, h: 175.6, l: 172.3, c: 175.1, v: 55.3 },
	{ o: 175.3, h: 177.1, l: 174.8, c: 176.4, v: 49.2 },
	{ o: 176.2, h: 176.6, l: 173.6, c: 174.2, v: 44.1 },
	{ o: 174.0, h: 174.4, l: 171.2, c: 171.8, v: 52.8 },
	{ o: 171.6, h: 172.3, l: 169.1, c: 169.6, v: 48.4 },
	{ o: 169.4, h: 170.1, l: 166.8, c: 167.2, v: 51.5 },
	{ o: 167.0, h: 167.6, l: 164.9, c: 165.4, v: 47.2 },
	{ o: 165.2, h: 165.9, l: 163.2, c: 163.8, v: 43.6 },
	{ o: 164.1, h: 166.4, l: 163.7, c: 165.9, v: 39.4 },
	{ o: 165.7, h: 166.2, l: 164.2, c: 164.7, v: 36.8 },
	{ o: 164.9, h: 167.3, l: 164.6, c: 166.8, v: 41.3 },
	{ o: 167.0, h: 168.6, l: 166.5, c: 168.1, v: 44.7 },
	{ o: 168.3, h: 168.7, l: 166.9, c: 167.3, v: 38.9 },
	{ o: 167.5, h: 168.9, l: 167.1, c: 168.4, v: 40.1 },
	{ o: 168.6, h: 170.3, l: 168.3, c: 169.9, v: 45.8 },
	{ o: 170.1, h: 171.6, l: 169.8, c: 171.21, v: 49.3 },
	{ o: 171.6, h: 178.9, l: 171.3, c: 178.42, v: 68.3 },
];

/** Session labels, keyed to candle index. */
export const candleTicks = [
	{ index: 0, label: '1 Jul' },
	{ index: 10, label: '15 Jul' },
	{ index: 21, label: '30 Jul' },
	{ index: 31, label: '14 Aug' },
];

/** The armed rule the final candle clears. */
export const nvdaTarget = 178.0;
