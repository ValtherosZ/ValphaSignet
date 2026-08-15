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

const TV_SCAN_URL = 'https://scanner.tradingview.com/america/scan';
const TV_LOGO_BASE = 'https://s3-symbol-logo.tradingview.com';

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

	// --- D1 cache lookup (empty logoid = cached miss sentinel) ---
	const cached = await env.DB
		.prepare('SELECT logoid FROM symbol_logoids WHERE symbol = ?')
		.bind(symbol)
		.first<{ logoid: string }>()
		.catch(() => null);

	if (cached) {
		// Known-miss sentinel (empty string) — resolve without another
		// TradingView round-trip.
		if (!cached.logoid) return Response.json({ url: null, logoid: null });
		return Response.json({
			url: `${TV_LOGO_BASE}/${cached.logoid}.svg`,
			logoid: cached.logoid
		});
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
	return Response.json({ url, logoid });
}
