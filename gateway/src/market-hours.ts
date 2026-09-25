/**
 * US equity market-hours awareness — port of `src/lib/market-hours.ts`.
 *
 * Pure date math via `Intl` (no DOM), safe in the Worker runtime. Handles
 * EST/EDT automatically via `America/New_York`. Weekends + regular session
 * only (NYSE holidays not modelled — acceptable: a holiday just polls at the
 * open cadence and serves the prior close from cache).
 */

/** Market-aware freshness TTL (seconds) shared by the gateway cache policy. */
export const TTL_OPEN_SECS = 30;
export const TTL_CLOSED_SECS = 6 * 60 * 60;
/** Crypto serves 24/7 from Yahoo (free, unbudgeted) — 10s keeps prices fresh
 *  without touching the Finnhub REST budget. */
export const TTL_CRYPTO_SECS = 10;

/** Per-request stale-grace window: serve last-known within this age (ms). */
export const STALE_GRACE_MS = 20 * 60 * 1000;

/** Current quote TTL in seconds, sized by whether the session is open. */
export function quoteTtlSeconds(at: Date = new Date()): number {
	return isMarketOpen(at) ? TTL_OPEN_SECS : TTL_CLOSED_SECS;
}

/** Detects Yahoo Finance crypto format: BTC-USD, ETH-USD, SOL-USD, etc. */
export function isCryptoSymbol(symbol: string): boolean {
	return /^[A-Z0-9]+-USD$/.test(symbol);
}

/** Per-symbol TTL — crypto always 10s (24/7 market, Yahoo unbudgeted). */
export function quoteTtlSecondsFor(symbol: string, at: Date = new Date()): number {
	if (isCryptoSymbol(symbol)) return TTL_CRYPTO_SECS;
	return quoteTtlSeconds(at);
}

/** `true` if the instant is inside the regular NYSE session (Mon–Fri 09:30–16:00 ET). */
export function isMarketOpen(at: Date = new Date()): boolean {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: 'America/New_York',
		weekday: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	}).formatToParts(at);
	const get = (t: string) => parts.find((p) => p.type === t)?.value || '';

	const wd = get('weekday');
	if (wd === 'Sat' || wd === 'Sun') return false;

	let hour = parseInt(get('hour'), 10);
	if (hour === 24) hour = 0; // some runtimes emit "24" for midnight
	const minute = parseInt(get('minute'), 10);
	const mins = hour * 60 + minute;

	return mins >= 9 * 60 + 30 && mins < 16 * 60; // 09:30 ≤ t < 16:00 ET
}
