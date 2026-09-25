import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import {
	tvScan, parseRow, makeBody, COLUMNS,
	type ScreenerResult, type SectorAggregate,
} from '@/lib/server/screener';
import { getWorkerSearch } from '@/lib/server/worker';

const CACHE_TTL = 5 * 60_000;
const cache = new Map<string, { data: any; ts: number }>();

const EXCHANGES = ['NASDAQ', 'NYSE', 'AMEX', 'OTC'];

function withCache<T>(key: string, fn: () => Promise<T>): Promise<T> {
	const cached = cache.get(key);
	if (cached && Date.now() - cached.ts < CACHE_TTL) return cached.data;
	return fn().then((data) => {
		cache.set(key, { data, ts: Date.now() });
		return data;
	});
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

async function fetchSectorsLive(): Promise<SectorAggregate[]> {
	return withCache('__sectors__', () => import('@/lib/server/screener').then(m => m.fetchSectorAggregates()));
}

/**
 * Blend Yahoo (Worker `/search`) symbol results into the TradingView set.
 * Yahoo covers non-US listings (`7203.T`, `AIR.PA`) the `america`-market TV
 * scanner can't see. TV rows win on symbol collisions (they carry rich
 * fundamentals); Yahoo CRYPTOCURRENCY/INDEX/CURRENCY quotes are skipped —
 * the client merges its own crypto catalog, and index/currency symbols
 * (`^GSPC`, `EURUSD=X`) fail the downstream quote/history regexes. Yahoo
 * rows carry no fundamentals (price stays 0 → the UI hides the price chip).
 */
async function mergeYahooResults(
	query: string,
	limit: number,
	tvRows: ScreenerResult[]
): Promise<ScreenerResult[]> {
	const yahoo = await getWorkerSearch(query, limit);
	if (!yahoo || yahoo.length === 0) return tvRows;
	const seen = new Set(tvRows.map((r) => r.symbol.toUpperCase()));
	const out = [...tvRows];
	const cap = limit + 5;
	for (const y of yahoo) {
		if (out.length >= cap) break;
		if (y.type !== 'EQUITY' && y.type !== 'ETF') continue;
		const sym = y.symbol.toUpperCase();
		// Downstream-safe: gateway history/quote validation is ^[A-Z0-9.-]{1,10}$
		if (!/^[A-Z0-9.\-]{1,10}$/.test(sym)) continue;
		if (seen.has(sym)) continue;
		seen.add(sym);
		out.push({
			symbol: sym,
			name: y.name,
			price: 0,
			change: 0,
			changePercent: 0,
			volume: 0,
			marketCap: null,
			pe: null,
			pb: null,
			divYield: null,
			rsi: null,
			sector: null,
			industry: null,
			weekPerf: null,
			high52: null,
			low52: null,
			relVolume: null,
			exchange: y.exchange_display || y.exchange || null
		});
	}
	return out;
}

async function fetchSectorsCached(): Promise<{ sectors: SectorAggregate[]; fromCache: boolean; cacheAge: number }> {
	const { data, error } = await (supabaseAdmin as any)
		.from('cached_sectors')
		.select('data, updated_at')
		.eq('id', 1)
		.maybeSingle();
	if (error || !data) {
		const sectors = await fetchSectorsLive();
		return { sectors, fromCache: false, cacheAge: 0 };
	}
	const ageMs = Date.now() - new Date(data.updated_at).getTime();
	const sectors = (typeof data.data === 'string' ? JSON.parse(data.data) : data.data) as SectorAggregate[];
	return { sectors, fromCache: true, cacheAge: ageMs };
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

export interface DayImbalanceRow extends ScreenerResult {
	/** changePercent × relVolume — direction × conviction for the day. */
	score: number;
}

/**
 * Today's imbalance ranking: scan the liquid universe (volume-sorted
 * POPULAR_FILTER set), score each row as dayChange% × relativeVolume(10d)
 * server-side, sort, and return the top `count` for the requested side.
 * Buy side = strongest positive conviction days; sell side = most negative.
 * Cached briefly — after the close, stale-while-revalidate pins that
 * session's ranking until the next trading day.
 */
async function fetchDayImbalance(
	side: 'buy' | 'sell',
	count: number
): Promise<DayImbalanceRow[]> {
	return withCache(`__day-imbalance__${side}__${count}`, async () => {
		const body = makeBody({
			sort: { sortBy: 'volume', sortOrder: 'desc' },
			range: [0, 150],
			filter: POPULAR_FILTER
		});
		const rows = (await tvScan(body))
			.map(parseRow)
			.filter((r) => r.relVolume != null && r.relVolume > 0 && Number.isFinite(r.changePercent))
			.map((r) => ({ ...r, score: r.changePercent * (r.relVolume as number) }))
			.filter((r) => (side === 'buy' ? r.score > 0 : r.score < 0))
			.sort((a, b) => (side === 'buy' ? b.score - a.score : a.score - b.score));
		return rows.slice(0, count);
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
		// `earnings_release_date` holds the LAST reported date for most large
		// caps between seasons (confirmed: 2026-09 TV returned only past dates
		// → the calendar rendered permanently empty). `earnings_release_next_date`
		// carries the confirmed NEXT release — use it, falling back to the old
		// column only when next is null (treat null as "not yet scheduled").
		const body = makeBody({
			columns: [
				...COLUMNS,
				'earnings_release_date',
				'earnings_release_time',
				'earnings_per_share_fq',
				'earnings_release_next_date',
			],
			sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
			range: [0, 150],
			filter: [
				{ left: 'is_primary', operation: 'equal', right: true },
				{ left: 'market_cap_basic', operation: 'egreater', right: 1e10 },
				{ left: 'earnings_release_next_date', operation: 'nempty' },
			],
		});

		const rows = await tvScan(body);
		const fromTs = Math.floor(new Date(from + 'T00:00:00Z').getTime() / 1000);
		const toTs = Math.floor(new Date(to + 'T23:59:59Z').getTime() / 1000);

		const results: EarningsResult[] = [];
		for (const row of rows) {
			const d = row.d;
			// Extra-column indexes (COLUMNS occupies 0-15 since
			// relative_volume_10d_calc landed): 16 = release date (last),
			// 17 = release time, 18 = EPS fq, 19 = NEXT release date.
			const earnTs = d[19] as number | null;
			if (!earnTs || earnTs < fromTs || earnTs > toTs) continue;

			const dateStr = new Date(earnTs * 1000).toISOString().split('T')[0];
			const earnTime = d[17] as number | null;

			results.push({
				symbol: row.s?.split(':')[1] || row.s,
				name: (d[1] as string) || (d[0] as string) || row.s,
				date: dateStr,
				time: earnTime === 0 ? 'BMO' : earnTime === 1 ? 'AMC' : null,
				epsEstimated: (d[18] as number | null) ?? null,
				marketCap: (d[4] as number | null) ?? 0,
			});
		}

		// Calendar order (soonest first) — TV sorts by market cap, not date.
		results.sort((a, b) => a.date.localeCompare(b.date));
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
			const { sectors, fromCache, cacheAge } = await fetchSectorsCached();
			if (sectors.length > 0) {
				const isFresh = fromCache && cacheAge < 5 * 60_000;
				const cacheControl = isFresh
					? 'public, s-maxage=300, stale-while-revalidate=600'
					: 'public, s-maxage=60, stale-while-revalidate=300';
				return Response.json(
					{ sectors },
					{ headers: { 'Cache-Control': cacheControl } }
				);
			}
			const live = await fetchSectorsLive();
			return Response.json(
				{ sectors: live },
				{ headers: { 'Cache-Control': live.length > 0 ? 'public, s-maxage=300' : 'no-store' } }
			);
		}
		if (mode === 'movers') return Response.json(await fetchMovers(limit));
		if (mode === 'popular') return Response.json({ results: await fetchPopular(limit) });
		if (mode === 'day-imbalance') {
			const side = url.searchParams.get('side') === 'sell' ? 'sell' : 'buy';
			return Response.json(
				{ side, results: await fetchDayImbalance(side, Math.max(limit, 20)) },
				{ headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' } }
			);
		}
		if (mode === 'earnings') {
			const from = url.searchParams.get('from') || new Date().toISOString().split('T')[0];
			const to = url.searchParams.get('to') || new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0];
			return Response.json({ earnings: await fetchEarnings(from, to) });
		}
		if (!searchQuery) return Response.json({ results: [] });
		const tvRows = await fetchScreener(searchQuery, limit);
		const results = await mergeYahooResults(searchQuery, limit, tvRows);
		return Response.json(
			{ results },
			{ headers: { 'Cache-Control': results.length > 0 ? 'public, s-maxage=60, stale-while-revalidate=300' : 'no-store' } }
		);
	} catch {
		return Response.json({ results: [], error: 'Screener request failed' }, { status: 500 });
	}
};
