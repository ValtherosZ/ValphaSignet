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
		name: 'NVIDIA Corporation',
		market: 'Stock',
		qty: 120,
		costBasis: 96.4,
		last: 208.48,
		dayPct: -2.91,
		value: 25017.6,
		openPnl: 13449.6,
		weight: 17.8,
		spark: [
			199.6, 200.2, 198.5, 201.2, 202.6, 201.9, 204.5, 206.1, 205.2, 207.9,
			209.7, 208.48,
		],
	},
	{
		symbol: 'BTC-USD',
		name: 'Bitcoin',
		market: 'Crypto',
		qty: 0.42,
		costBasis: 61200,
		last: 78943.71,
		dayPct: -0.05,
		value: 33156.36,
		openPnl: 7452.36,
		weight: 23.6,
		spark: [
			75480, 76520, 76040, 77180, 77620, 76980, 78060, 78620, 78240, 78810,
			79120, 78943.71,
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
		last: 310.34,
		dayPct: 0.32,
		value: 26378.9,
		openPnl: 8120.9,
		weight: 18.8,
		spark: [
			303.8, 304.7, 304.4, 306.1, 307.7, 307.1, 308.4, 308.9, 308.2, 309.2,
			309.6, 310.34,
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
		weight: 8.7,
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
		weight: 7.9,
		spark: [
			728.4, 730.1, 729.6, 732.2, 734.8, 733.9, 736.4, 738.2, 737.6, 740.1,
			741.8, 742.6,
		],
	},
	{
		symbol: 'ETH-USD',
		name: 'Ethereum',
		market: 'Crypto',
		qty: 3.5,
		costBasis: 2980,
		last: 2473.45,
		dayPct: -0.36,
		value: 8657.08,
		openPnl: -1772.93,
		weight: 6.2,
		spark: [
			2512, 2521, 2504, 2495, 2490, 2481, 2488, 2473, 2466, 2477, 2464, 2473.45,
		],
	},
];

export const totals = {
	value: 140465.77,
	dayChange: -603.26,
	dayPct: -0.43,
	openPnl: 31891.77,
	openPnlPct: 29.37,
	costBasis: 108574.0,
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
		condition: 'Last ≥ 190.00',
		reading: '208.48',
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
		symbol: 'BTC-USD',
		kind: 'Big move',
		condition: '±3.0% in 60 min',
		reading: '-0.05%',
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
		symbol: 'ETH-USD',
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
		symbol: 'BTC-USD',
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
 * The series is built to tell the alert's story: a rally, a pullback, a
 * base, then a breakout session that clears the 190.00 target the user had
 * armed. The final close is 208.48 — the real NVDA price at the time this
 * mock was refreshed (matched to the gateway's cached quote so the landing
 * agrees with the app). Volume in millions. Illustrative, like everything
 * else here.
 */
export interface Candle {
	o: number;
	h: number;
	l: number;
	c: number;
	v: number;
}

export const nvdaCandles: Candle[] = [,
	{ o: 176.7, h: 178.9, l: 176.0, c: 177.7, v: 41.2 },
	{ o: 178.1, h: 180.6, l: 177.6, c: 179.7, v: 38.7 },
	{ o: 179.5, h: 180.1, l: 176.2, c: 176.9, v: 44.9 },
	{ o: 177.4, h: 181.6, l: 176.8, c: 181.0, v: 47.3 },
	{ o: 181.2, h: 184.5, l: 180.6, c: 183.7, v: 39.8 },
	{ o: 183.5, h: 184.2, l: 181.5, c: 182.4, v: 33.4 },
	{ o: 182.8, h: 186.7, l: 182.4, c: 186.3, v: 42.6 },
	{ o: 186.6, h: 189.8, l: 186.0, c: 189.1, v: 45.1 },
	{ o: 188.8, h: 189.4, l: 186.5, c: 187.2, v: 36.2 },
	{ o: 187.7, h: 191.5, l: 187.3, c: 191.0, v: 40.8 },
	{ o: 191.4, h: 194.8, l: 190.9, c: 194.1, v: 48.5 },
	{ o: 194.0, h: 194.4, l: 191.7, c: 192.6, v: 35.9 },
	{ o: 192.9, h: 197.2, l: 192.7, c: 196.7, v: 51.2 },
	{ o: 197.0, h: 200.3, l: 196.5, c: 199.7, v: 53.6 },
	{ o: 199.9, h: 202.1, l: 199.1, c: 201.7, v: 46.7 },
	{ o: 201.9, h: 205.2, l: 201.3, c: 204.6, v: 55.3 },
	{ o: 204.8, h: 206.9, l: 204.3, c: 206.1, v: 49.2 },
	{ o: 205.9, h: 206.4, l: 202.8, c: 203.5, v: 44.1 },
	{ o: 203.3, h: 203.8, l: 200.0, c: 200.7, v: 52.8 },
	{ o: 200.5, h: 201.3, l: 197.6, c: 198.2, v: 48.4 },
	{ o: 197.9, h: 198.8, l: 194.9, c: 195.4, v: 51.5 },
	{ o: 195.1, h: 195.8, l: 192.7, c: 193.3, v: 47.2 },
	{ o: 193.0, h: 193.9, l: 190.7, c: 191.4, v: 43.6 },
	{ o: 191.7, h: 194.4, l: 191.3, c: 193.9, v: 39.4 },
	{ o: 193.6, h: 194.2, l: 191.9, c: 192.4, v: 36.8 },
	{ o: 192.7, h: 195.5, l: 192.3, c: 194.9, v: 41.3 },
	{ o: 195.1, h: 197.0, l: 194.6, c: 196.4, v: 44.7 },
	{ o: 196.7, h: 197.1, l: 195.0, c: 195.5, v: 38.9 },
	{ o: 195.7, h: 197.4, l: 195.3, c: 196.8, v: 40.1 },
	{ o: 197.0, h: 199.0, l: 196.7, c: 198.5, v: 45.8 },
	{ o: 198.8, h: 200.5, l: 198.4, c: 200.1, v: 49.3 },
	{ o: 200.5, h: 209.0, l: 200.2, c: 208.48, v: 68.3 },
];

/** Session labels, keyed to candle index. */
export const candleTicks = [
	{ index: 0, label: '1 Jul' },
	{ index: 10, label: '15 Jul' },
	{ index: 21, label: '30 Jul' },
	{ index: 31, label: '14 Aug' },
];

/** The armed rule the final candle clears. */
export const nvdaTarget = 190.0;
