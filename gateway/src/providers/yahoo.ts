/**
 * Provider for Yahoo Finance - includes OHLCV history and crypto quote fetching.
 * Mirrors the SvelteKit `src/lib/api/yahoo-finance.ts` logic: crumb/cookie
 * authentication → chart API. Crumb is cached at two levels: module-level
 * (per-isolate) and D1 `yahoo_crumb` (cross-isolate) so new isolates don't
 * re-fetch the Yahoo homepage unnecessarily.
 */
import type { CachedQuote, Env } from '../env';

const YF_BASE = 'https://query1.finance.yahoo.com';

/** Crumb TTL — 6 hours. Yahoo crumbs are long-lived; 1h was unnecessarily aggressive. */
const CRUMB_TTL_MS = 6 * 60 * 60 * 1000;

let crumbCache: { crumb: string; cookie: string; ts: number } | null = null;

async function fetchCrumb(): Promise<{ crumb: string; cookie: string }> {
	// Bounded: the Yahoo homepage is a large HTML doc — an unbounded fetch
	// hangs the caller (warmCrumb / history path) if the connection stalls.
	const res = await fetch(`${YF_BASE}/`, { redirect: 'follow', signal: AbortSignal.timeout(8_000) });
	const cookie = (res.headers as any).getSetCookie?.()?.join('; ') || '';
	const html = await res.text();
	const crumbMatch = html.match(/"CrumbStore":\{"crumb":"([^"]+)"\}/);
	const crumb = crumbMatch?.[1] || '';
	return { crumb, cookie };
}

async function getCrumb(env?: Env): Promise<{ crumb: string; cookie: string }> {
	if (crumbCache && Date.now() - crumbCache.ts < CRUMB_TTL_MS && crumbCache.crumb) {
		return { crumb: crumbCache.crumb, cookie: crumbCache.cookie };
	}
	if (env?.DB) {
		try {
			const row = await env.DB.prepare('SELECT crumb, cookie, ts FROM yahoo_crumb WHERE id = 1').first<{ crumb: string; cookie: string; ts: number }>();
			if (row && Date.now() - row.ts < CRUMB_TTL_MS && row.crumb) {
				crumbCache = { crumb: row.crumb, cookie: row.cookie, ts: row.ts };
				return { crumb: row.crumb, cookie: row.cookie };
			}
		} catch {}
	}
	const result = await fetchCrumb();
	if (!result.crumb) {
		if (env?.DB) {
			try {
				const stale = await env.DB.prepare('SELECT crumb, cookie FROM yahoo_crumb WHERE id = 1').first<{ crumb: string; cookie: string }>();
				if (stale?.crumb) {
					crumbCache = { crumb: stale.crumb, cookie: stale.cookie, ts: Date.now() };
					return { crumb: stale.crumb, cookie: stale.cookie };
				}
			} catch {}
		}
		crumbCache = null;
		throw new Error('Yahoo Finance: failed to obtain crumb');
	}
	crumbCache = { ...result, ts: Date.now() };
	if (env?.DB) {
		await env.DB.prepare(
			'INSERT OR REPLACE INTO yahoo_crumb (id, crumb, cookie, ts) VALUES (1, ?, ?, ?)'
		).bind(result.crumb, result.cookie, Date.now()).run().catch(() => {});
	}
	return result;
}

/** Pre-warm the Yahoo crumb cache (called from pre-market cron). */
export async function warmCrumb(env: Env): Promise<void> {
	try {
		const result = await fetchCrumb();
		if (result.crumb) {
			crumbCache = { ...result, ts: Date.now() };
			await env.DB.prepare(
				'INSERT OR REPLACE INTO yahoo_crumb (id, crumb, cookie, ts) VALUES (1, ?, ?, ?)'
			).bind(result.crumb, result.cookie, Date.now()).run().catch(() => {});
			console.log('[crumb] pre-warmed successfully');
		}
	} catch (e) {
		console.error('[crumb] pre-warm failed:', e);
	}
}

export interface OHLCVCandle {
	date: string;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

function cleanCandles(
	timestamps: number[],
	q: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] },
	/** Intraday rows keep the TIME component — date-only would collapse
	 *  every hourly candle of a session onto one x position. */
	intraday = false
): OHLCVCandle[] {
	let lastVol = 0;
	const out: OHLCVCandle[] = [];
	for (let i = 0; i < timestamps.length; i++) {
		const volRaw = q.volume?.[i];
		if (typeof volRaw === 'number' && Number.isFinite(volRaw)) lastVol = volRaw;
		const o = q.open?.[i] ?? null;
		const h = q.high?.[i] ?? null;
		const l = q.low?.[i] ?? null;
		const c = q.close?.[i] ?? null;
		if (![o, h, l, c].every((v) => typeof v === 'number' && Number.isFinite(v)) || (c as number) <= 0) continue;
		out.push({
			date: intraday
				? new Date(timestamps[i] * 1000).toISOString()
				: new Date(timestamps[i] * 1000).toISOString().split('T')[0],
			open: o as number,
			high: h as number,
			low: l as number,
			close: c as number,
			volume: lastVol
		});
	}
	return out;
}

export async function fetchYahooHistory(
	env: Env | undefined,
	symbol: string,
	range: string,
	interval: string
): Promise<OHLCVCandle[]> {
	let crumb = '';
	let cookie = '';
	try {
		const c = await getCrumb(env);
		crumb = c.crumb;
		cookie = c.cookie;
	} catch {
		/* proceed without crumb */
	}

	const url = new URL(`${YF_BASE}/v8/finance/chart/${symbol}`);
	url.searchParams.set('range', range);
	url.searchParams.set('interval', interval);
	if (crumb) url.searchParams.set('crumb', crumb);

	const res = await fetch(url.toString(), {
		signal: AbortSignal.timeout(8000),
		headers: {
			'User-Agent':
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
			...(cookie ? { Cookie: cookie } : {})
		}
	});

	if (!res.ok) {
		// Only an auth-shaped answer means the crumb is bad (Yahoo answers a
		// stale crumb with 401). A 404 for one delisted symbol or a 429 used
		// to throw the cached crumb away as well, and every later fetch then
		// re-scraped the Yahoo home page.
		if (res.status === 401 || res.status === 403) crumbCache = null;
		throw new Error(`Yahoo Finance ${res.status}`);
	}

	const data: any = await res.json();
	const result = data?.chart?.result?.[0];
	if (!result) return [];

	const timestamps: number[] = result.timestamp || [];
	const q = result.indicators?.quote?.[0] || {};
	return cleanCandles(timestamps, q, ['5m', '15m', '30m', '60m', '1h'].includes(interval));
}

interface YahooChartMeta {
	regularMarketPrice?: number;
	chartPreviousClose?: number;
	previousClose?: number;
	regularMarketDayHigh?: number;
	regularMarketDayLow?: number;
	regularMarketOpen?: number;
}

/**
 * Fetch a single crypto quote from Yahoo Finance via the chart API.
 * Uses `meta` block for price/OHLC — no budget DO needed (Yahoo is free).
 * Returns `CachedQuote` in the same shape as Finnhub's fetchQuote.
 *
 * `creds` short-circuits the per-call crumb dance: the batch wrapper
 * resolves it ONCE so N parallel fetches don't race N D1 crumb reads on a
 * cold isolate. `null` means "resolved, but no crumb available" — also fine.
 */
export async function fetchYahooQuote(
	env: Env | undefined,
	symbol: string,
	creds?: { crumb: string; cookie: string } | null
): Promise<CachedQuote | null> {
	// Interval 30m (not 2m): only `meta` is consumed, but the response still
	// carries the full candle array — 2m parses ~390 candles vs ~13 at 30m
	// for identical meta. This call runs 8+×/minute inside the warm cron,
	// and that JSON parsing was a meaningful share of the free-plan 10ms
	// CPU envelope ("Exceeded CPU Limit" kills at market open, 2026-09-25).
	let crumb = '';
	let cookie = '';
	if (creds !== undefined) {
		crumb = creds?.crumb ?? '';
		cookie = creds?.cookie ?? '';
	} else {
		try {
			const c = await getCrumb(env);
			crumb = c.crumb;
			cookie = c.cookie;
		} catch {
			/* proceed without crumb */
		}
	}

	const url = new URL(`${YF_BASE}/v8/finance/chart/${symbol}`);
	url.searchParams.set('range', '1d');
	url.searchParams.set('interval', '30m');
	if (crumb) url.searchParams.set('crumb', crumb);

	try {
		const res = await fetch(url.toString(), {
			signal: AbortSignal.timeout(8000),
			headers: {
				'User-Agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				...(cookie ? { Cookie: cookie } : {})
			}
		});

		if (!res.ok) {
			// See fetchYahooHistory: only 401/403 mean the crumb itself is bad.
			if (res.status === 401 || res.status === 403) crumbCache = null;
			return null;
		}

		const data: any = await res.json();
		const meta: YahooChartMeta | undefined = data?.chart?.result?.[0]?.meta;
		if (!meta || typeof meta.regularMarketPrice !== 'number' || meta.regularMarketPrice <= 0) {
			return null;
		}

		const price = meta.regularMarketPrice;
		const prevClose = meta.chartPreviousClose ?? meta.previousClose ?? price;
		const change = price - prevClose;
		const changePercent = prevClose > 0 ? (change / prevClose) * 100 : 0;

		return {
			symbol,
			price,
			change,
			change_percent: changePercent,
			high: meta.regularMarketDayHigh ?? price,
			low: meta.regularMarketDayLow ?? price,
			open: meta.regularMarketOpen ?? prevClose,
			previous_close: prevClose,
			updated_at: new Date().toISOString()
		};
	} catch {
		return null;
	}
}

/** Fetch many crypto quotes from Yahoo (parallel, no budget gating). */
export async function fetchYahooQuotes(
	env: Env | undefined,
	symbols: string[]
): Promise<Map<string, CachedQuote>> {
	// Resolve the crumb ONCE for the whole batch. Without this, every
	// parallel fetchYahooQuote races its own getCrumb — on a cold isolate
	// (module cache empty) that's N identical D1 reads before the first
	// response populates the cache.
	let creds: { crumb: string; cookie: string } | null = null;
	try {
		creds = await getCrumb(env);
	} catch {
		/* proceed without crumb */
	}
	const results = await Promise.allSettled(symbols.map((s) => fetchYahooQuote(env, s, creds)));
	const out = new Map<string, CachedQuote>();
	for (const r of results) {
		if (r.status === 'fulfilled' && r.value) out.set(r.value.symbol, r.value);
	}
	return out;
}

/**
 * General market news via Yahoo's search endpoint — the only Yahoo surface
 * serving broad (non-symbol) headlines, and unlike Finnhub's Reuters feed
 * every item carries a real article thumbnail (`thumbnail.resolutions`).
 * Routed through the Worker because Cloudflare egress reaches Yahoo where
 * some datacenter IPs (e.g. Vercel serverless) get challenged. Returns []
 * on any failure — the BFF falls back to its direct fetch.
 */
export async function fetchYahooMarketNews(limit: number): Promise<unknown[]> {
	let crumb = '';
	let cookie = '';
	try {
		const c = await getCrumb(undefined);
		crumb = c.crumb;
		cookie = c.cookie;
	} catch {
		/* proceed without crumb */
	}

	const url = new URL(`${YF_BASE}/v1/finance/search`);
	url.searchParams.set('q', 'stock market');
	url.searchParams.set('newsCount', String(Math.min(Math.max(limit, 1), 20)));
	url.searchParams.set('quotesCount', '0');
	if (crumb) url.searchParams.set('crumb', crumb);

	try {
		const res = await fetch(url.toString(), {
			signal: AbortSignal.timeout(8000),
			headers: {
				'User-Agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				...(cookie ? { Cookie: cookie } : {})
			}
		});
		if (!res.ok) return [];
		const data: any = await res.json();
		return Array.isArray(data?.news) ? data.news : [];
	} catch {
		return [];
	}
}

/** Normalized Yahoo symbol-search result. */
export interface YahooSearchResult {
	symbol: string;
	name: string;
	exchange: string;
	exchange_display: string;
	type: string;
	type_display: string;
}

/**
 * Symbol search via Yahoo's `/v1/finance/search` (quotes only — newsCount=0).
 * Extends coverage beyond the TradingView US scanner: international listings
 * (`7203.T`, `AIR.PA`), indices, ETFs, and Yahoo-native crypto pairs. Routed
 * through the Worker for the same egress reason as the news feeds (Yahoo
 * challenges some datacenter IPs). Returns [] on any failure — the BFF just
 * shows TradingView-only results.
 */
export async function fetchYahooSearch(
	env: Env | undefined,
	q: string,
	count: number
): Promise<YahooSearchResult[]> {
	let crumb = '';
	let cookie = '';
	try {
		const c = await getCrumb(env);
		crumb = c.crumb;
		cookie = c.cookie;
	} catch {
		/* proceed without crumb */
	}

	const url = new URL(`${YF_BASE}/v1/finance/search`);
	url.searchParams.set('q', q);
	url.searchParams.set('quotesCount', String(Math.min(Math.max(count, 1), 20)));
	url.searchParams.set('newsCount', '0');
	url.searchParams.set('enableFuzzyQuery', 'false');
	if (crumb) url.searchParams.set('crumb', crumb);

	try {
		const res = await fetch(url.toString(), {
			signal: AbortSignal.timeout(8000),
			headers: {
				'User-Agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				...(cookie ? { Cookie: cookie } : {})
			}
		});
		if (!res.ok) return [];
		const data: any = await res.json();
		if (!Array.isArray(data?.quotes)) return [];
		const out: YahooSearchResult[] = [];
		for (const item of data.quotes) {
			// Yahoo mixes in non-selectable entities (isYahooFinance=false).
			if (item?.isYahooFinance === false) continue;
			const symbol = typeof item?.symbol === 'string' ? item.symbol : '';
			if (!symbol) continue;
			out.push({
				symbol,
				name: item.shortname || item.longname || symbol,
				exchange: item.exchange || '',
				exchange_display: item.exchDisp || item.exchange || '',
				type: item.quoteType || 'EQUITY',
				type_display: item.typeDisp || item.quoteType || ''
			});
		}
		return out;
	} catch {
		return [];
	}
}

/**
 * Per-symbol news via the same Yahoo search endpoint (`q=<symbol>`) — returns
 * the raw Yahoo item shape (uuid/title/publisher/link/thumbnail/relatedTickers)
 * with REAL article thumbnails, unlike Finnhub's company-news wire where
 * Yahoo-syndicated items carry only the publisher logo as `image`. The BFF's
 * client normalizer (`normalizeYahoo`) consumes this shape per item, so the
 * response can mix shapes freely with the Finnhub fallback. Returns [] on any
 * failure — `handleSymbolNews` then falls back to Finnhub company-news.
 */
export async function fetchYahooSymbolNews(symbol: string, limit: number): Promise<unknown[]> {
	let crumb = '';
	let cookie = '';
	try {
		const c = await getCrumb(undefined);
		crumb = c.crumb;
		cookie = c.cookie;
	} catch {
		/* proceed without crumb */
	}

	const url = new URL(`${YF_BASE}/v1/finance/search`);
	url.searchParams.set('q', symbol.toUpperCase());
	url.searchParams.set('newsCount', String(Math.min(Math.max(limit, 1), 20)));
	url.searchParams.set('quotesCount', '0');
	if (crumb) url.searchParams.set('crumb', crumb);

	try {
		const res = await fetch(url.toString(), {
			signal: AbortSignal.timeout(8000),
			headers: {
				'User-Agent':
					'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
				...(cookie ? { Cookie: cookie } : {})
			}
		});
		if (!res.ok) return [];
		const data: any = await res.json();
		return Array.isArray(data?.news) ? data.news : [];
	} catch {
		return [];
	}
}
