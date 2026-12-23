/**
 * The one definition of a crypto symbol, shared by the app and the gateway.
 *
 * Three copies used to disagree. The gateway matched `-USD` only; the quotes
 * polling gate also matched `-USDT`, `-USDC` and `-PERP`; the trade dialog's
 * helper matched `-USD` with a 2 to 10 character base. A `-USDT` pair was
 * therefore polled around the clock as crypto, streamed over the stock
 * websocket, and fetched from Finnhub as a stock — where it does not exist —
 * then cached for six hours as if the market were closed.
 *
 * Yahoo Finance pair format: the coin, a dash, the quote currency.
 */

const CRYPTO_SYMBOL_RE = /^[A-Z0-9]+-(USD|USDT|USDC|PERP)$/;

export function isCryptoSymbol(symbol: string): boolean {
	return CRYPTO_SYMBOL_RE.test((symbol ?? '').toUpperCase());
}

/** The coin behind a pair: `BTC-USD` → `BTC`, `ETH-USDT` → `ETH`. */
export function cryptoBase(symbol: string): string {
	return (symbol ?? '').toUpperCase().replace(/-(USD|USDT|USDC|PERP)$/, '');
}
