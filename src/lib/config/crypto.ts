/**
 * Crypto support — catalog + helpers for the frontend.
 *
 * The backend already routes `*-USD` symbols to Yahoo Finance for quotes /
 * history / warm (see `gateway/src/providers/yahoo.ts`, `routes/warm.ts`,
 * `routes/quotes.ts`). This file powers the *entry point*: a typeahead catalog
 * for discoverability, an `isCryptoSymbol` predicate shared across components,
 * and a price formatter that adapts decimals for sub-cent coins.
 */
import type { ScreenerResult } from '$lib/queries/screener';

export interface CryptoCatalogEntry {
	symbol: string;
	name: string;
}

/**
 * Curated typeahead catalog (~20 coins). Discoverability only — the
 * SymbolSearch free-text fallback lets users add ANY `*-USD` Yahoo symbol, not
 * just these. Symbols kept warm by the gateway cron are a subset of this list.
 */
export const CRYPTO_CATALOG: CryptoCatalogEntry[] = [
	{ symbol: 'BTC-USD', name: 'Bitcoin' },
	{ symbol: 'ETH-USD', name: 'Ethereum' },
	{ symbol: 'SOL-USD', name: 'Solana' },
	{ symbol: 'BNB-USD', name: 'BNB' },
	{ symbol: 'XRP-USD', name: 'XRP' },
	{ symbol: 'ADA-USD', name: 'Cardano' },
	{ symbol: 'DOGE-USD', name: 'Dogecoin' },
	{ symbol: 'AVAX-USD', name: 'Avalanche' },
	{ symbol: 'LINK-USD', name: 'Chainlink' },
	{ symbol: 'MATIC-USD', name: 'Polygon' },
	{ symbol: 'DOT-USD', name: 'Polkadot' },
	{ symbol: 'LTC-USD', name: 'Litecoin' },
	{ symbol: 'ATOM-USD', name: 'Cosmos' },
	{ symbol: 'UNI-USD', name: 'Uniswap' },
	{ symbol: 'TRX-USD', name: 'TRON' },
	{ symbol: 'SHIB-USD', name: 'Shiba Inu' },
	{ symbol: 'NEAR-USD', name: 'NEAR Protocol' },
	{ symbol: 'APT-USD', name: 'Aptos' },
	{ symbol: 'FIL-USD', name: 'Filecoin' },
	{ symbol: 'ICP-USD', name: 'Internet Computer' }
];

/** Yahoo Finance crypto format: BTC-USD, ETH-USD, SOL-USD, … */
export function isCryptoSymbol(symbol: string): boolean {
	return /^[A-Z0-9]{2,10}-USD$/.test((symbol ?? '').toUpperCase());
}

/**
 * Bases of famous stock tickers. The SymbolSearch free-text fallback offers
 * `<BASE>-USD` crypto for ANY term when the stock screener returns nothing
 * (glitch/timeout) — that's how "AAPL" became a $0.18 `AAPL-USD` token
 * holding. These bases never get the free-text crypto offer, and picking
 * such a pair anywhere triggers a "did you mean the stock?" warning.
 * Not exhaustive — a heuristic for the realistic mistake cases.
 */
const COMMON_STOCK_BASES = new Set([
	'AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA', 'AVGO', 'JPM',
	'V', 'MA', 'UNH', 'LLY', 'XOM', 'WMT', 'KO', 'PEP', 'HD', 'PG', 'COST',
	'ADBE', 'CRM', 'NFLX', 'AMD', 'INTC', 'QCOM', 'TXN', 'BABA', 'ORCL',
	'CVX', 'ABBV', 'MRK', 'PLTR', 'COIN', 'MSTR', 'HOOD', 'SQ', 'PYPL',
	'SOFI', 'RIVN', 'LCID', 'NIO', 'SPY', 'QQQ', 'IWM', 'DIA', 'ARKK'
]);

/** Strip the `-USD` suffix from a crypto symbol ("BTC-USD" → "BTC"). */
export function cryptoBase(symbol: string): string {
	return (symbol ?? '').toUpperCase().replace(/-USD$/, '');
}

/** True when a `-USD` pair's base is almost certainly a STOCK typo (AAPL-USD). */
export function isLikelyStockBase(base: string): boolean {
	return COMMON_STOCK_BASES.has((base ?? '').toUpperCase());
}

/**
 * Price formatter that adapts decimals for crypto. Sub-cent coins (SHIB, PEPE)
 * would render as `$0.00` at the default 2dp, so use more decimals below $1.
 * Stocks (and crypto >= $1) keep the usual 2dp.
 */
export function formatPrice(
	value: number | null | undefined,
	symbol?: string
): string {
	if (value == null || !Number.isFinite(value)) return '—';
	const isCrypto = symbol ? isCryptoSymbol(symbol) : false;
	const dp = !isCrypto || value >= 1 ? 2 : value >= 0.01 ? 4 : value >= 0.0001 ? 6 : 8;
	return (
		'$' +
		value.toLocaleString(undefined, {
			minimumFractionDigits: dp,
			maximumFractionDigits: dp
		})
	);
}

/**
 * Build a synthetic `ScreenerResult` for a crypto symbol so the existing
 * SymbolSearch render + NewTradeDialog on-pick path consume it unchanged.
 * Price/change are left at 0; the dialog's `fetchEngineQuotes` fills them on
 * pick (routes `*-USD` → Yahoo).
 */
export function cryptoToScreenerResult(symbol: string, name?: string): ScreenerResult & { __crypto: true } {
	const display = name ?? symbol.replace('-USD', '');
	return {
		symbol: symbol.toUpperCase(),
		name: display,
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
		__crypto: true
	};
}
