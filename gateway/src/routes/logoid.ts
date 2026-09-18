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

const EXCHANGES = ['NASDAQ', 'NYSE', 'AMEX'];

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
	const kvKey = `logoid:${symbol}`;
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
