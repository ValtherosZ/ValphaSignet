import type { RequestHandler } from '@sveltejs/kit';

const CACHE_TTL = 60_000;
const cache = new Map<string, { data: any; ts: number }>();

const COLUMNS = [
	'name', 'description', 'close', 'volume', 'market_cap_basic',
	'price_earnings_ttm', 'price_book_fq', 'dividends_yield_current',
	'RSI', 'change', 'sector', 'industry', 'Perf.W',
	'price_52_week_high', 'price_52_week_low',
];

interface ScreenerResult {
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
}

interface SectorAggregate {
	sector: string;
	avgChangePercent: number;
	avgPe: number | null;
	totalMarketCap: number;
	stockCount: number;
	topStocks: { symbol: string; name: string; changePercent: number }[];
}

const EXCHANGES = ['NASDAQ', 'NYSE', 'AMEX', 'OTC'];

function makeBody(overrides: Record<string, any> = {}): any {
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

function withCache<T>(key: string, fn: () => Promise<T>): Promise<T> {
	const cached = cache.get(key);
	if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;
	return fn().then((data) => {
		cache.set(key, { data, ts: Date.now() });
		return data;
	});
}

async function tvScan(body: any): Promise<any[]> {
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

function parseRow(row: any): ScreenerResult {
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
	};
}

const knownAliases: Record<string, string[]> = {
	'apple': ['AAPL'], 'tesla': ['TSLA'], 'google': ['GOOGL', 'GOOG'],
	'microsoft': ['MSFT'], 'amazon': ['AMZN'], 'meta': ['META'],
	'nvidia': ['NVDA'], 'netflix': ['NFLX'], 'intel': ['INTC'],
	'amd': ['AMD'], 'disney': ['DIS'], 'palantir': ['PLTR'],
	'berkshire': ['BRK.B', 'BRK.A'],
	'tsmc': ['TSM'], 'taiwan semiconductor': ['TSM'],
	'asml': ['ASML'], 'alibaba': ['BABA'], 'sony': ['SONY'],
	'toyota': ['TM'], 'sap': ['SAP'], 'nio': ['NIO'],
	'coca cola': ['KO'], 'coke': ['KO'], 'walmart': ['WMT'],
	'visa': ['V'], 'mastercard': ['MA'], 'pfizer': ['PFE'],
	'jpmorgan': ['JPM'], 'jpm': ['JPM'], 'bank of america': ['BAC'],
	'boeing': ['BA'], 'caterpillar': ['CAT'], 'chevron': ['CVX'],
	'exxon': ['XOM'], 'home depot': ['HD'], 'salesforce': ['CRM'],
	'adobe': ['ADBE'], 'broadcom': ['AVGO'], 'costco': ['COST'],
	'pepsi': ['PEP'], 'mcdonalds': ['MCD'], 'nike': ['NKE'],
	'starbucks': ['SBUX'], 'uber': ['UBER'], 'spotify': ['SPOT'],
	'snowflake': ['SNOW'], 'paypal': ['PYPL'], 'block': ['SQ'],
	'coinbase': ['COIN'], 'robinhood': ['HOOD'],
	'johnson': ['JNJ'], 'jnj': ['JNJ'], 'procter': ['PG'],
	'eli lilly': ['LLY'], 'merck': ['MRK'], 'abbott': ['ABT'],
	'oracle': ['ORCL'], 'cisco': ['CSCO'], 'texas instruments': ['TXN'],
	'qualcomm': ['QCOM'], 'micron': ['MU'], 'applied materials': ['AMAT'],
	'lockheed': ['LMT'], 'general electric': ['GE'], 'ge': ['GE'],
	'ford': ['F'], 'general motors': ['GM'], 'gm': ['GM'],
};

const TICKER_RE = /^[A-Z.]{1,6}$/;

async function fetchScreener(query: string, limit: number): Promise<ScreenerResult[]> {
	return withCache(`${query}:${limit}`, async () => {
		const trimmed = query.trim();
		const tickers = trimmed.split(',').map((s) => s.trim().toUpperCase()).filter((s) => TICKER_RE.test(s));
		const isTickerLookup = tickers.length > 0 && tickers.every((t) => TICKER_RE.test(t));

		const body = makeBody({ range: [0, limit] });

		let rows: any[] = [];

		if (isTickerLookup) {
			body.symbols.tickers = tickers.flatMap((t) => EXCHANGES.map((e) => `${e}:${t}`));
			body.filter = [{ left: 'is_primary', operation: 'equal', right: true }];
			rows = await tvScan(body);
			if (rows.length === 0) {
				delete body.filter;
				rows = await tvScan(body);
			}
		} else {
			body.filter = [
				{ left: 'description', operation: 'like', right: trimmed.toLowerCase() },
				{ left: 'is_primary', operation: 'equal', right: true },
			];
			rows = await tvScan(body);
			if (rows.length === 0) {
				body.filter = [
					{ left: 'name', operation: 'like', right: trimmed.toUpperCase() },
					{ left: 'is_primary', operation: 'equal', right: true },
				];
				rows = await tvScan(body);
			}
			if (rows.length === 0 && trimmed.length <= 5) {
				body.symbols.tickers = EXCHANGES.slice(0, 3).map((e) => `${e}:${trimmed.toUpperCase()}`);
				body.filter = [{ left: 'is_primary', operation: 'equal', right: true }];
				rows = await tvScan(body);
			}
		}

		return rows.map(parseRow);
	});
}

async function fetchSectors(): Promise<SectorAggregate[]> {
	return withCache('__sectors__', async () => {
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
	});
}

const MOVER_FILTER = [
	{ left: 'is_primary', operation: 'equal', right: true },
	{ left: 'market_cap_basic', operation: 'egreater', right: 2e9 },
	{ left: 'close', operation: 'egreater', right: 5 },
];

async function fetchMovers(count: number): Promise<{ gainers: ScreenerResult[]; losers: ScreenerResult[] }> {
	return withCache(`__movers__${count}`, async () => {
		const base = makeBody({ range: [0, count], filter: MOVER_FILTER });
		const [gainerRows, loserRows] = await Promise.all([
			tvScan({ ...base, sort: { sortBy: 'change', sortOrder: 'desc' } }),
			tvScan({ ...base, sort: { sortBy: 'change', sortOrder: 'asc' } }),
		]);
		return { gainers: gainerRows.map(parseRow), losers: loserRows.map(parseRow) };
	});
}

const POPULAR_FILTER = [
	{ left: 'is_primary', operation: 'equal', right: true },
	{ left: 'market_cap_basic', operation: 'egreater', right: 1e10 },
	{ left: 'close', operation: 'egreater', right: 5 },
];

async function fetchPopular(count: number): Promise<ScreenerResult[]> {
	return withCache(`__popular__${count}`, async () => {
		const body = makeBody({ sort: { sortBy: 'volume', sortOrder: 'desc' }, range: [0, count], filter: POPULAR_FILTER });
		return (await tvScan(body)).map(parseRow);
	});
}

interface EarningsResult {
	symbol: string;
	name: string;
	date: string;
	time: 'BMO' | 'AMC' | null;
	epsEstimated: number | null;
	marketCap: number;
}

async function fetchEarnings(from: string, to: string): Promise<EarningsResult[]> {
	return withCache(`__earnings__${from}:${to}`, async () => {
		const body = makeBody({
			columns: [
				...COLUMNS,
				'earnings_release_date',
				'earnings_release_time',
				'earnings_per_share_fq',
			],
			sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
			range: [0, 150],
			filter: [
				{ left: 'is_primary', operation: 'equal', right: true },
				{ left: 'market_cap_basic', operation: 'egreater', right: 1e10 },
				{ left: 'earnings_release_date', operation: 'nempty' },
			],
		});

		const rows = await tvScan(body);
		const fromTs = Math.floor(new Date(from + 'T00:00:00Z').getTime() / 1000);
		const toTs = Math.floor(new Date(to + 'T23:59:59Z').getTime() / 1000);

		const results: EarningsResult[] = [];
		for (const row of rows) {
			const d = row.d;
			const earnTs = d[15] as number | null;
			if (!earnTs || earnTs < fromTs || earnTs > toTs) continue;

			const dateStr = new Date(earnTs * 1000).toISOString().split('T')[0];
			const earnTime = d[16] as number | null;

			results.push({
				symbol: row.s?.split(':')[1] || row.s,
				name: (d[1] as string) || (d[0] as string) || row.s,
				date: dateStr,
				time: earnTime === 0 ? 'BMO' : earnTime === 1 ? 'AMC' : null,
				epsEstimated: (d[17] as number | null) ?? null,
				marketCap: (d[4] as number | null) ?? 0,
			});
		}

		return results;
	});
}

export const GET: RequestHandler = async ({ url }) => {
	const mode = url.searchParams.get('mode');
	let searchQuery = (url.searchParams.get('q') || '').trim();
	const alias = knownAliases[searchQuery.toLowerCase()];
	if (alias) searchQuery = alias[0];
	const limit = Math.min(parseInt(url.searchParams.get('limit') || '10') || 10, 50);

	try {
		if (mode === 'sectors') {
			// Public market data shared across users — edge-cache so the CDN
			// absorbs the fan-out (TradingView only sees ~1 hit/60s). Empty
			// results stay no-store so a transient scanner outage isn't cached.
			const sectors = await fetchSectors();
			const cacheControl = sectors.length > 0
				? 'public, s-maxage=60, stale-while-revalidate=300'
				: 'no-store';
			return Response.json(
				{ sectors },
				{ headers: { 'Cache-Control': cacheControl } }
			);
		}
		if (mode === 'movers') return Response.json(await fetchMovers(limit));
		if (mode === 'popular') return Response.json({ results: await fetchPopular(limit) });
		if (mode === 'earnings') {
			const from = url.searchParams.get('from') || new Date().toISOString().split('T')[0];
			const to = url.searchParams.get('to') || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
			return Response.json({ earnings: await fetchEarnings(from, to) });
		}
		if (!searchQuery) return Response.json({ results: [] });
		return Response.json({ results: await fetchScreener(searchQuery, limit) });
	} catch {
		return Response.json({ results: [], error: 'Screener request failed' }, { status: 500 });
	}
};
