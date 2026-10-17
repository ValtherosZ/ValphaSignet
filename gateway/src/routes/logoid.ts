/**
 * `GET /logoid/:symbol` — resolve a ticker to a TradingView logo SVG URL.
 *
 * TradingView hosts company logos as SVGs at:
 *   https://s3-symbol-logo.tradingview.com/{logoid}.svg
 *
 * The `logoid` is a slug (e.g., "nvidia", "apple", "berkshire-hathaway")
 * fetched from TradingView's scanner API. Cached permanently in D1 —
 * logoids never change, so each symbol is looked up at most once.
 */
import type { Env } from '../env';
import { kvGet, kvPut } from '../lib/kv-cache';

const TV_SCAN_URL = 'https://scanner.tradingview.com/america/scan';
const TV_LOGO_BASE = 'https://s3-symbol-logo.tradingview.com';

/**
 * Curated crypto logos. The TV scanner has no logoids for crypto (its crypto
 * endpoint returns ""), so pairs resolve here BEFORE the stock scanner:
 *   - Yahoo-style pairs (`BTC-USD`, `ETH-USD`) would otherwise cache as
 *     permanent misses ('') and render colored initials forever.
 *   - Bare crypto tickers can mis-map to unrelated securities (BTC →
 *     Grayscale Bitcoin Trust).
 * Most are self-hosted brand SVGs (simple-icons, MIT) in the app's
 * `static/crypto-logos/` — same origin, no CSP change; TRX uses a verified
 * TV CDN slug. Coins outside this map honestly fall back to initials.
 * Values are FULL urls; D1-stored entries starting with http(s) or / pass
 * through unchanged, bare slugs remain legacy TV logoids.
 */
const CRYPTO_LOGOS: Record<string, string> = {
	btc: '/crypto-logos/btc.svg',
	eth: '/crypto-logos/eth.svg',
	sol: '/crypto-logos/sol.svg',
	xrp: '/crypto-logos/xrp.svg',
	ada: '/crypto-logos/ada.svg',
	doge: '/crypto-logos/doge.svg',
	ltc: '/crypto-logos/ltc.svg',
	dot: '/crypto-logos/dot.svg',
	link: '/crypto-logos/link.svg',
	matic: '/crypto-logos/matic.svg',
	trx: `${TV_LOGO_BASE}/tron.svg`
};

const EXCHANGES = ['NASDAQ', 'NYSE', 'AMEX', 'OTC'];

/**
 * Yahoo-style international suffix → TradingView exchange prefix (#219).
 * The symbol is matched on its suffix, then queried against the global
 * scanner (`scanner.tradingview.com/global/scan`) with the mapped prefix.
 * Verified working (2026-10-17): KRX:005610 → spc-samlip, TSE:4186 →
 * tokyo-ohka-kogyo, XETR:AMZ → amazon, TSX:AMZN → amazon, BMFBOVESPA:TSMC34
 * → taiwan-semiconductor, BCBA:AAPL → apple.
 */
const SUFFIX_MAP: Record<string, string> = {
	'.KS': 'KRX', // Korea
	'.KQ': 'KRX', // Korea (KOSDAQ)
	'.T': 'TSE', // Japan (Tokyo)
	'.JP': 'TSE', // Japan (alt)
	'.DE': 'XETR', // Germany (Xetra)
	'.F': 'FRA', // Germany (Frankfurt)
	'.TO': 'TSX', // Canada (Toronto)
	'.V': 'TSXV', // Canada (TSX Venture)
	'.AS': 'EURONEXT', // Netherlands
	'.BR': 'EURONEXT', // France
	'.PA': 'EURONEXT', // France (Paris)
	'.MI': 'MILAM', // Italy (Milan)
	'.MC': 'BME', // Spain (Madrid)
	'.SW': 'SIX', // Switzerland
	'.KL': 'MYX', // Malaysia
	'.BK': 'SET', // Thailand
	'.SS': 'SSE', // China (Shanghai)
	'.SZ': 'SZSE', // China (Shenzhen)
	'.HK': 'HKEX', // Hong Kong
	'.SI': 'SGX', // Singapore
	'.AX': 'ASX', // Australia
	'.NZ': 'NZX', // New Zealand
	'.SA': 'BMFBOVESPA', // Brazil
	'.B3': 'BMFBOVESCA', // Brazil (alt)
	'.MX': 'BMV', // Mexico
	'.IL': 'TASE', // Israel
	'.L': 'LSE', // UK (London)
	'.WA': 'WSE', // Poland (Warsaw)
	'.PR': 'PRG', // Czech (Prague)
	'.AT': 'ATH', // Greece (Athens)
	'.IR': 'ISE', // Ireland
	'.OL': 'OSE', // Norway
	'.ST': 'STO', // Sweden
	'.CO': 'CPH', // Denmark
	'.HE': 'HEL', // Finland
	'.IS': 'ICE', // Iceland
	'.RG': 'RTS', // Russia
	'.TR': 'IST', // Turkey
	'.VI': 'VIE', // Austria
	'.BE': 'BER', // Belgium
	'.PT': 'LIS', // Portugal
	'.JK': 'IDX', // Indonesia
	'.PS': 'KRX', // Philippines → map to KRX (closest)
	'.TW': 'TWSE', // Taiwan
	'.CN': 'TSX', // Canada (Canadian_nv) → TSX
	'.TH': 'SET' // Thailand (alt)
};

/** Extract the exchange prefix for a suffixed symbol (e.g. `005610.KS` → `KRX`). */
function suffixExchange(symbol: string): { prefix: string; base: string } | null {
	const dot = symbol.lastIndexOf('.');
	if (dot < 1 || dot === symbol.length - 1) return null;
	const suffix = symbol.slice(dot).toUpperCase();
	const prefix = SUFFIX_MAP[suffix];
	if (!prefix) return null;
	return { prefix, base: symbol.slice(0, dot) };
}

interface TvRow {
	s: string;
	d: (string | number | null)[];
}

export async function handleLogoid(env: Env, symbolRaw: string): Promise<Response> {
	const symbol = symbolRaw.toUpperCase().trim();
	if (!/^[A-Z0-9.-]{1,10}$/.test(symbol)) {
		return Response.json({ url: null, logoid: null });
	}

	// API_CACHE front layer — logoids are permanent; cache 30d.
	// v2 (#219): bumped to invalidate the 403 permanent-miss sentinels cached
	// under v1 when only NASDAQ/NYSE/AMEX were queried.
	const kvKey = `logoid:v2:${symbol}`;
	const cached = await kvGet<{ url: string | null; logoid: string | null }>(env, kvKey);
	if (cached) {
		return Response.json(cached, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
	}

	// --- Crypto resolution (before cache AND scanner) ---
	// Strip quote-currency suffixes to get the base coin; a match in the
	// curated map wins immediately (see CRYPTO_LOGOS docs above).
	const cryptoBase = symbol.replace(/-(USDT|USDC|USD|PERP)+$/i, '').toLowerCase();
	const cryptoUrl = CRYPTO_LOGOS[cryptoBase];
	if (cryptoUrl) {
		await env.DB
			.prepare(
				`INSERT INTO symbol_logoids (symbol, logoid, exchange) VALUES (?, ?, ?)
				ON CONFLICT(symbol) DO UPDATE SET logoid = excluded.logoid, exchange = excluded.exchange`
			)
			.bind(symbol, cryptoUrl, 'CRYPTO')
			.run()
			.catch(() => {});
		await kvPut(env, kvKey, { url: cryptoUrl, logoid: cryptoBase }, 2592000).catch(() => {});
		return Response.json({ url: cryptoUrl, logoid: cryptoBase }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
	}

	// --- International suffix detection (#219) ---
	// Symbols like `005610.KS` / `ASML.AS` get routed to the global scanner
	// with the mapped exchange prefix — the america scanner can never match them.
	const intl = suffixExchange(symbol);
	if (intl) {
		const resolved = await queryGlobalScanner(env, `${intl.prefix}:${intl.base}`);
		if (resolved) {
			await storeLogoid(env, symbol, resolved.logoid, intl.prefix, kvKey);
			return jsonLogoid(resolved.logoid, resolved.logoid);
		}
		// Fall through to D1 cache + miss sentinel (same as US path).
	}

	// --- D1 cache lookup (empty logoid = cached miss sentinel) ---
	const d1Cached = await env.DB
		.prepare('SELECT logoid FROM symbol_logoids WHERE symbol = ?')
		.bind(symbol)
		.first<{ logoid: string }>()
		.catch(() => null);

	if (d1Cached) {
		// Known-miss sentinel (empty logoid) — resolve without another
		// TradingView round-trip.
		if (!d1Cached.logoid) {
			await kvPut(env, kvKey, { url: null, logoid: null }, 2592000).catch(() => {});
			return Response.json({ url: null, logoid: null }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
		}
		// Full urls (crypto / self-hosted) pass through; bare slugs are
		// legacy TradingView logoids.
		const url = /^(https?:\/\/|\/)/.test(d1Cached.logoid)
			? d1Cached.logoid
			: `${TV_LOGO_BASE}/${d1Cached.logoid}.svg`;
		await kvPut(env, kvKey, { url, logoid: d1Cached.logoid }, 2592000).catch(() => {});
		return Response.json({ url, logoid: d1Cached.logoid }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
	}

	// --- TradingView scanner lookup (try each exchange) ---
	const tickers = EXCHANGES.map((ex) => `${ex}:${symbol}`);
	let logoid: string | null = null;
	let exchange: string | null = null;

	try {
		const res = await fetch(TV_SCAN_URL, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Origin: 'https://www.tradingview.com',
				Referer: 'https://www.tradingview.com/'
			},
			body: JSON.stringify({
				symbols: { tickers },
				columns: ['name', 'logoid']
			}),
			signal: AbortSignal.timeout(8_000)
		});
		if (res.ok) {
			const json = (await res.json()) as { data?: TvRow[] };
			const rows = json.data ?? [];
			if (rows.length > 0) {
				const row = rows[0];
				logoid = (row.d[1] as string) ?? null;
				exchange = row.s.split(':')[0] ?? null;
			}
		}
	} catch (e) {
		console.error(`[logoid] scanner failed for ${symbol}:`, e);
	}

	// --- Cache in D1: hits store the slug, misses store '' (sentinel) so
	// unknown symbols don't re-hit TradingView on every request. ---
	await env.DB
		.prepare(
			`INSERT INTO symbol_logoids (symbol, logoid, exchange) VALUES (?, ?, ?)
			ON CONFLICT(symbol) DO UPDATE SET logoid = excluded.logoid, exchange = excluded.exchange`
		)
		.bind(symbol, logoid ?? '', exchange)
		.run()
		.catch(() => {});

	const url = logoid ? `${TV_LOGO_BASE}/${logoid}.svg` : null;
	await kvPut(env, kvKey, { url, logoid }, 2592000).catch(() => {});
	return Response.json({ url, logoid }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
}

// ─── Helpers (#219) ─────────────────────────────────────────

/** Build the response JSON with the CDN URL from a logoid slug. */
function jsonLogoid(logoid: string, _slug: string): Response {
	const url = `${TV_LOGO_BASE}/${logoid}.svg`;
	return Response.json({ url, logoid }, { headers: { 'Cache-Control': 'public, s-maxage=86400' } });
}

/** Persist a resolved logoid to D1 + KV. */
async function storeLogoid(env: Env, symbol: string, logoid: string, exchange: string, kvKey: string): Promise<void> {
	await env.DB
		.prepare(
			`INSERT INTO symbol_logoids (symbol, logoid, exchange) VALUES (?, ?, ?)
			ON CONFLICT(symbol) DO UPDATE SET logoid = excluded.logoid, exchange = excluded.exchange`
		)
		.bind(symbol, logoid, exchange)
		.run()
		.catch(() => {});
	await kvPut(env, kvKey, { url: `${TV_LOGO_BASE}/${logoid}.svg`, logoid }, 2592000).catch(() => {});
}

/** Query the TradingView GLOBAL scanner with a prefixed ticker (e.g. `KRX:005610`). */
async function queryGlobalScanner(env: Env, ticker: string): Promise<{ logoid: string } | null> {
	try {
		const res = await fetch('https://scanner.tradingview.com/global/scan', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Origin: 'https://www.tradingview.com',
				Referer: 'https://www.tradingview.com/'
			},
			body: JSON.stringify({
				symbols: { tickers: [ticker] },
				columns: ['name', 'logoid']
			}),
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) return null;
		const json = (await res.json()) as { data?: TvRow[] };
		const row = json.data?.[0];
		const logoid = (row?.d?.[1] as string) ?? null;
		return logoid ? { logoid } : null;
	} catch (e) {
		console.error(`[logoid] global scanner failed for ${ticker}:`, e);
		return null;
	}
}
