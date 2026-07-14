import { createQuery, type CreateQueryResult } from '@tanstack/svelte-query';
import { createAuthQuery } from '$lib/queries/create-auth-query';
import { queryKeys } from '$lib/queries/keys';
import { quoteRefetchMs } from '$lib/market-hours';
import { POLL } from '$lib/config/polling';
import { useAuth } from '$lib/auth/clerk.svelte';
import { fetchEngineQuotes } from '$lib/engine-fetch';
import type { Asset, ClosedTrade, Strategy } from '$lib/db/types';

// ---- Wire types matching the SvelteKit BFF responses -----------------------

export interface PortfolioResponse {
	positions: Asset[];
	closedTrades: ClosedTrade[];
	strategies: Strategy[];
	cash: number;
	/** Last-known quotes embedded server-side by the BFF (best-effort). */
	quotes?: QuotesResponse;
}

export interface Quote {
	symbol: string;
	price: number;
	change: number;
	changePercent: number;
	high: number;
	low: number;
	open: number;
	previousClose: number;
	/** Set when the BFF served a stale-but-grace cache entry. */
	_stale?: boolean;
}

export type QuotesResponse = Record<string, Quote>;

export interface Holding {
	id: string;
	symbol: string;
	name: string;
	shares: number;
	price: number;
	change: number;
	changePercent: number;
	todayPnl: number;
	value: number;
	costBasis: number;
	unrealizedPnl: number;
	unrealizedPnlPercent: number;
}

export interface PortfolioWithQuotes {
	/** Underlying portfolio query state. */
	portfolio: CreateQueryResult<PortfolioResponse>;
	/** Underlying quotes query state. */
	quotes: CreateQueryResult<QuotesResponse>;
	holdings: Holding[];
	holdingsValue: number;
	totalValue: number;
	totalCost: number;
	totalChange: number;
	totalChangePercent: number;
	/** Today's % change vs yesterday's portfolio value. */
	todayChangePercent: number;
	/** Total unrealized P&L % (current value vs cost basis). */
	totalPnlPercent: number;
	cash: number;
	loading: boolean;
	portfolioLoading: boolean;
	error: string | null;
	/** Quote-fetch failure only (does not block showing positions). */
	quotesError: string | null;
	/** Positions exist but no quotes resolved yet — show placeholder values. */
	isDemo: boolean;
	/** True once any real quote data is available (embedded or live). */
	quotesLoaded: boolean;
	refetch: () => Promise<void>;
}

// ---- Fetchers --------------------------------------------------------------

async function fetchPortfolio(): Promise<PortfolioResponse> {
	const res = await fetch('/api/assets');
	if (!res.ok) throw new Error(`Failed to fetch portfolio: ${res.status}`);
	return res.json() as Promise<PortfolioResponse>;
}

// ---- Holdings symbol cache (eliminates portfolio→quotes waterfall) --------
// On repeat visits, the user's holding symbols are read from localStorage
// immediately so the quotes query can start in parallel with the portfolio
// fetch, instead of waiting for it. Stale cache is harmless — the quotes
// query refetches when the real symbols arrive.
const SYMBOLS_CACHE_KEY = 'vs_holdings_symbols';

function getCachedSymbols(): string[] {
	try {
		const raw = localStorage.getItem(SYMBOLS_CACHE_KEY);
		return raw ? (JSON.parse(raw) as string[]) : [];
	} catch {
		return [];
	}
}

function cacheSymbols(symbols: string[]): void {
	try {
		localStorage.setItem(SYMBOLS_CACHE_KEY, JSON.stringify(symbols));
	} catch {
		/* private mode / quota */
	}
}

// ---- Hooks -----------------------------------------------------------------

/**
 * Auth-aware portfolio query. Keyed under `['auth', userId, 'portfolio', 'assets']`
 * via `createAuthQuery`. Stays disabled until Clerk reports a signed-in user.
 */
export function usePortfolio(): CreateQueryResult<PortfolioResponse> {
	return createAuthQuery<PortfolioResponse>((userId) => ({
		queryKey: queryKeys.portfolio.assets(),
		queryFn: () => {
			// `userId` is in scope so the fetcher can be user-scoped, but the
			// BFF reads auth from Clerk's cookie directly. The explicit arg is
			// useful for logging or future engine proxy calls.
			void userId;
			return fetchPortfolio();
		},
		staleTime: 30_000,
		retry: 2
	}));
}

// ---- Circuit breaker for the edge gateway -------------------------------
// After 3 consecutive failures, stop polling for 2 minutes to avoid
// hammering a sick worker. Resets on the first successful fetch after
// the cooldown expires.
let consecutiveFailures = 0;
let circuitOpenUntil = 0;
const CIRCUIT_THRESHOLD = 3;
const CIRCUIT_COOLDOWN_MS = 120_000; // 2 min

function isCircuitOpen(): boolean {
	if (circuitOpenUntil === 0) return false;
	if (Date.now() >= circuitOpenUntil) {
		// Half-open: allow one probe request.
		circuitOpenUntil = 0;
		return false;
	}
	return true;
}

function recordSuccess() {
	consecutiveFailures = 0;
	circuitOpenUntil = 0;
}

function recordFailure() {
	consecutiveFailures++;
	if (consecutiveFailures >= CIRCUIT_THRESHOLD) {
		circuitOpenUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
	}
}

// ---- Global symbol registry -----------------------------------------------
// Collects symbols from ALL active useQuotes callers into one reactive set.
// This ensures every caller produces the SAME TanStack Query key, so only
// ONE Worker /quotes/batch request fires — even when 5 components each
// request overlapping symbol sets (BigMoveWatcher, Dashboard, Watchlist,
// Analytics, NewTradeDialog). Symbols are refcounted so they stay alive
// while any caller needs them and are removed when the last caller
// unmounts.
const symbolRefs = $state<Record<string, number>>({});

function registerSymbols(syms: string[]): () => void {
	for (const s of syms) {
		symbolRefs[s] = (symbolRefs[s] ?? 0) + 1;
	}
	return () => {
		for (const s of syms) {
			const v = (symbolRefs[s] ?? 1) - 1;
			if (v <= 0) delete symbolRefs[s];
			else symbolRefs[s] = v;
		}
	};
}

function getRegisteredSymbols(): string[] {
	return Object.keys(symbolRefs).sort();
}

/**
 * Quotes query. Polls at market-aware cadence: fast during US cash session,
 * slow when closed.
 *
 * Takes a symbol accessor so consumers can pass a `$derived` array (e.g. symbols
 * pulled from a portfolio query) and have the query key update reactively.
 *
 * **Deduplication:** the caller's symbols are registered into a module-level
 * refcount map. The actual query key is derived from the **global union** of
 * all registered symbols, so every active `useQuotes` caller shares one
 * TanStack Query → one Worker request.
 *
 * **Edge gateway:** quotes are fetched directly from the Cloudflare Worker at
 * `${VITE_WORKER_URL}/quotes/batch` with a Clerk session JWT bearer (see
 * `engine-fetch.ts`). The Worker owns the Cache API → D1 → Finnhub cascade.
 * Disabled until signed in; TanStack `retry` handles transient failures.
 *
 * **Circuit breaker:** after 3 consecutive failures, polling pauses for 2 min
 * to avoid hammering a down worker. The QuoteErrorBanner surfaces the outage.
 * `useAuth()` is called here (component-init scope) per the
 * `useClerkContext` constraint.
 */
export function useQuotes(getSymbols: () => string[]): CreateQueryResult<QuotesResponse> {
	const auth = useAuth();

	$effect(() => {
		const syms = getSymbols().map((s) => s.toUpperCase());
		return registerSymbols(syms);
	});

	return createQuery<QuotesResponse>(() => {
		const symbols = getRegisteredSymbols();
		return {
			queryKey: queryKeys.quotes.bySymbols(symbols),
			queryFn: async () => {
				if (symbols.length === 0) return {};
				if (!auth.isSignedIn) return {};
				if (isCircuitOpen()) return {};
				const token = await auth.getToken();
				if (!token) return {};
				try {
					const result = await fetchEngineQuotes(symbols, token);
					recordSuccess();
					return result;
				} catch (err) {
					recordFailure();
					throw err;
				}
			},
			enabled: symbols.length > 0,
			staleTime: POLL.quotesOpen,
			refetchInterval: () => {
				if (isCircuitOpen()) return CIRCUIT_COOLDOWN_MS;
				return quoteRefetchMs();
			},
			retry: 2,
			placeholderData: (prev: QuotesResponse | undefined) => prev
		};
	});
}

/**
 * Composes `usePortfolio` + `useQuotes` and returns derived holdings/summary
 * values. MUST be called during a component's initialisation — it calls the
 * hooks above, which read Svelte context.
 */
export function usePortfolioWithQuotes(): PortfolioWithQuotes {
	const portfolio = usePortfolio();

	// Actual symbols from portfolio (empty until the fetch resolves).
	const actualSymbols = $derived(portfolio.data?.positions?.map((p) => p.symbol) ?? []);

	// Persist to localStorage so the next page load can start quotes
	// immediately without waiting for the portfolio fetch.
	$effect(() => {
		if (actualSymbols.length > 0) cacheSymbols([...actualSymbols]);
	});

	// Use actual symbols if available, fall back to cached symbols so
	// the quotes query starts in parallel with the portfolio fetch.
	const quotes = useQuotes(() =>
		actualSymbols.length > 0 ? actualSymbols : getCachedSymbols()
	);

	const positions = $derived(portfolio.data?.positions ?? []);
	// Merge embedded quotes (from BFF, best-effort) with live Worker quotes.
	// Live quotes override embedded — they're fresher.
	const quoteMap = $derived({
		...(portfolio.data?.quotes ?? {}),
		...(quotes.data ?? {})
	});

	const holdings = $derived.by<Holding[]>(() => {
		return positions.map((pos) => {
			const quote = quoteMap[pos.symbol];
			const price = quote?.price ?? pos.average_cost;
			const costBasis = pos.average_cost * pos.quantity;
			const value = price * pos.quantity;
			const unrealizedPnl = value - costBasis;
			return {
				id: pos.id,
				symbol: pos.symbol,
				name: pos.name ?? pos.symbol,
				shares: pos.quantity,
				price,
				change: quote?.change ?? 0,
				changePercent: quote?.changePercent ?? 0,
				todayPnl: (quote?.change ?? 0) * pos.quantity,
				value,
				costBasis,
				unrealizedPnl,
				unrealizedPnlPercent: costBasis > 0 ? (unrealizedPnl / costBasis) * 100 : 0
			};
		});
	});

	const cash = $derived(portfolio.data?.cash ?? 0);
	const holdingsValue = $derived(holdings.reduce((s, h) => s + h.value, 0));
	const totalCost = $derived(holdings.reduce((s, h) => s + h.costBasis, 0));
	// Total = Cash + Unrealized P&L (NOT net worth). Open positions count only
	// their gain/loss vs cost basis — the principal is treated as "locked
	// capital" that left cash when you bought. So opening a position DROPS the
	// total by the cost (cash out, no offsetting value since unrealized starts
	// at 0); closing returns the principal + gain to cash. This makes buys
	// visibly reduce the total and closes visibly increase it, per the user's
	// mental model, while live gains still show while holding.
	const totalValue = $derived(cash + (holdingsValue - totalCost));
	const totalChange = $derived(holdings.reduce((s, h) => s + h.change * h.shares, 0));
	const totalChangePercent = $derived(
		totalCost > 0 ? ((holdingsValue - totalCost) / totalCost) * 100 : 0
	);
	const todayChangePercent = $derived(
		holdingsValue > 0 ? (totalChange / (holdingsValue - totalChange)) * 100 : 0
	);
	const totalPnlPercent = $derived(
		totalCost > 0 ? ((holdingsValue - totalCost) / totalCost) * 100 : 0
	);
	// Portfolio ready = positions + cash available. Quotes may still be
	// loading — positions show with average_cost as fallback price, then
	// update when live quotes arrive. This eliminates the waterfall where
	// the entire dashboard waited for quotes before rendering anything.
	const loading = $derived(portfolio.isPending);
	const portfolioLoading = $derived(portfolio.isPending);
	const error = $derived(portfolio.error?.message ?? null);
	const quotesError = $derived(quotes.error?.message ?? null);
	const isDemo = $derived(
		positions.length > 0 && Object.keys(quoteMap).filter((k) => !k.startsWith('_')).length === 0 && !quotes.isPending
	);
	const quotesLoaded = $derived(
		Object.keys(quoteMap).filter((k) => !k.startsWith('_')).length > 0
	);

	async function refetch() {
		await Promise.all([portfolio.refetch(), quotes.refetch()]);
	}

	return {
		portfolio,
		quotes,
		get holdings() { return holdings; },
		get holdingsValue() { return holdingsValue; },
		get totalValue() { return totalValue; },
		get totalCost() { return totalCost; },
		get totalChange() { return totalChange; },
		get totalChangePercent() { return totalChangePercent; },
		get todayChangePercent() { return todayChangePercent; },
		get totalPnlPercent() { return totalPnlPercent; },
		get cash() { return cash; },
		get loading() { return loading; },
		get portfolioLoading() { return portfolioLoading; },
		get error() { return error; },
		get quotesError() { return quotesError; },
		get isDemo() { return isDemo; },
		get quotesLoaded() { return quotesLoaded; },
		refetch
	};
}
