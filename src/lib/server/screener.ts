/**
 * Shared TradingView scanner helpers — used by both the BFF screener route
 * and the warm-sectors cron. Keeps tvScan / parseRow / sector aggregation
 * in one place so the cron and the BFF never drift apart.
 */

export const COLUMNS = [
	'name', 'description', 'close', 'volume', 'market_cap_basic',
	'price_earnings_ttm', 'price_book_fq', 'dividends_yield_current',
	'RSI', 'change', 'sector', 'industry', 'Perf.W',
	'price_52_week_high', 'price_52_week_low',
	// Day-scoped: today's volume vs the 10-day average — the activity half
	// of the day-imbalance score (direction half is `change`).
	'relative_volume_10d_calc',
];

export interface ScreenerResult {
	symbol: string;
	name: string;
	price: number;
	change: number;
	changePercent: number;
	volume: number;
	marketCap: number | null;
	pe: number | null;
	pb: number | null;
	divYield: number | null;
	rsi: number | null;
	sector: string | null;
	industry: string | null;
	weekPerf: number | null;
	high52: number | null;
	low52: number | null;
	/** Today's volume ÷ 10-day average volume (day-scoped, ≥ 0). */
	relVolume: number | null;
	/** Primary listing exchange code (e.g. `NASDAQ`, `TYO`) — for search badges. */
	exchange?: string | null;
}

export interface SectorAggregate {
	sector: string;
	avgChangePercent: number;
	avgPe: number | null;
	totalMarketCap: number;
	stockCount: number;
	topStocks: { symbol: string; name: string; changePercent: number }[];
}

export function makeBody(overrides: Record<string, any> = {}): any {
	return {
		markets: ['america'],
		symbols: { query: { types: [] }, tickers: [] },
		options: { lang: 'en' },
		columns: COLUMNS,
		sort: { sortBy: 'volume', sortOrder: 'desc' },
		range: [0, 10],
		ignore_unknown_fields: false,
		...overrides,
	};
}

export async function tvScan(body: any): Promise<any[]> {
	try {
		const res = await fetch('https://scanner.tradingview.com/america/scan', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Origin: 'https://www.tradingview.com',
				Referer: 'https://www.tradingview.com/',
			},
			body: JSON.stringify(body),
		});
		if (!res.ok) return [];
		const json = await res.json();
		if (json.error) return [];
		return json.data || [];
	} catch {
		return [];
	}
}

export function parseRow(row: any): ScreenerResult {
	const d = row.d;
	const close = d[2] ?? 0;
	const change = d[9] ?? 0;
	const prevClose = close - change;
	return {
		symbol: row.s?.split(':')[1] || row.s,
		name: d[1] || d[0] || row.s,
		price: close,
		change,
		changePercent: prevClose !== 0 ? (change / prevClose) * 100 : 0,
		volume: d[3] ?? 0,
		marketCap: d[4] ?? null,
		pe: d[5] ?? null,
		pb: d[6] ?? null,
		divYield: d[7] ?? null,
		rsi: d[8] ?? null,
		sector: d[10] ?? null,
		industry: d[11] ?? null,
		weekPerf: d[12] ?? null,
		high52: d[13] ?? null,
		low52: d[14] ?? null,
		relVolume: d[15] ?? null,
		exchange: row.s?.includes(':') ? row.s.split(':')[0] : null,
	};
}

/**
 * Fetch top-150 US stocks by market cap from TradingView and aggregate
 * by sector. Returns empty array if TradingView is unreachable.
 */
export async function fetchSectorAggregates(): Promise<SectorAggregate[]> {
	const body = makeBody({
		sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
		range: [0, 150],
		filter: [
			{ left: 'is_primary', operation: 'equal', right: true },
			{ left: 'market_cap_basic', operation: 'nempty' },
			{ left: 'sector', operation: 'nempty' },
		],
	});

	const stocks = (await tvScan(body)).map(parseRow);

	const sectorMap = new Map<string, {
		changes: number[]; pes: number[]; totalCap: number; count: number;
		stocks: { symbol: string; name: string; changePercent: number }[];
	}>();

	for (const s of stocks) {
		if (!s.sector) continue;
		const sec = sectorMap.get(s.sector) || { changes: [], pes: [], totalCap: 0, count: 0, stocks: [] };
		sec.changes.push(s.changePercent);
		if (s.pe != null && s.pe > 0) sec.pes.push(s.pe);
		sec.totalCap += s.marketCap || 0;
		sec.count++;
		if (sec.stocks.length < 3) sec.stocks.push({ symbol: s.symbol, name: s.name, changePercent: s.changePercent });
		sectorMap.set(s.sector, sec);
	}

	return Array.from(sectorMap.entries()).map(([sector, d]) => ({
		sector,
		avgChangePercent: d.changes.reduce((a, b) => a + b, 0) / d.changes.length,
		avgPe: d.pes.length > 0 ? d.pes.reduce((a, b) => a + b, 0) / d.pes.length : null,
		totalMarketCap: d.totalCap,
		stockCount: d.count,
		topStocks: d.stocks,
	})).sort((a, b) => b.totalMarketCap - a.totalMarketCap);
}
