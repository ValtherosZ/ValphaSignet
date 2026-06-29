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
	symbol: string;
	name: string;
	shares: number;
	price: number;
	change: number;
	changePercent: number;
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
	totalValue: number;
	totalCost: number;
	totalChange: number;
	totalChangePercent: number;
	cash: number;
	loading: boolean;
	error: string | null;
	/** Positions exist but no quotes resolved yet — show placeholder values. */
	isDemo: boolean;
	refetch: () => Promise<void>;
}

// ---- Fetchers --------------------------------------------------------------

async function fetchPortfolio(): Promise<PortfolioResponse> {
	const res = await fetch('/api/assets');
	if (!res.ok) throw new Error(`Failed to fetch portfolio: ${res.status}`);
	return res.json() as Promise<PortfolioResponse>;
}

async function fetchQuotesForSymbols(symbols: string[]): Promise<QuotesResponse> {
	if (symbols.length === 0) return {};
	const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(symbols.join(','))}`);
	if (!res.ok) throw new Error(`Quotes fetch failed: ${res.status}`);
	return res.json() as Promise<QuotesResponse>;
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

/**
 * Quotes query. Polls at market-aware cadence: fast during US cash session,
 * slow when closed.
 *
 * Takes a symbol accessor so consumers can pass a `$derived` array (e.g. symbols
 * pulled from a portfolio query) and have the query key update reactively.
 *
 * **Direct-to-engine:** when a Clerk session JWT is available, quotes are
 * fetched directly from the Rust engine at `/engine/quotes/batch` (same-origin),
 * skipping the BFF hop. If that fails (or no token), it falls back to the BFF
 * `/api/quotes` aggregator (cache + engine + Yahoo fallback) so reliability is
 * preserved. `useAuth()` is called here (component-init scope) per the
 * `useClerkContext` constraint.
 */
export function useQuotes(getSymbols: () => string[]): CreateQueryResult<QuotesResponse> {
	const auth = useAuth();
	return createQuery<QuotesResponse>(() => {
		const symbols = [...new Set(getSymbols())].sort();
		return {
			queryKey: queryKeys.quotes.bySymbols(symbols),
			queryFn: async () => {
				if (symbols.length === 0) return {};
				// Prefer the direct-to-engine path when authenticated.
				if (auth.isSignedIn) {
					const token = await auth.getToken();
					if (token) {
						try {
							return await fetchEngineQuotes(symbols, token);
						} catch (e) {
							console.warn('[quotes] engine direct failed, falling back to BFF', e);
						}
					}
				}
				return fetchQuotesForSymbols(symbols);
			},
			enabled: symbols.length > 0,
			staleTime: POLL.quotesOpen,
			refetchInterval: quoteRefetchMs,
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
	const quotes = useQuotes(() => portfolio.data?.positions?.map((p) => p.symbol) ?? []);

	const positions = $derived(portfolio.data?.positions ?? []);
	const quoteMap = $derived(quotes.data ?? {});

	const holdings = $derived.by<Holding[]>(() => {
		return positions.map((pos) => {
			const quote = quoteMap[pos.symbol];
			const price = quote?.price ?? pos.average_cost;
			const costBasis = pos.average_cost * pos.quantity;
			const value = price * pos.quantity;
			const unrealizedPnl = value - costBasis;
			return {
				symbol: pos.symbol,
				name: pos.name ?? pos.symbol,
				shares: pos.quantity,
				price,
				change: quote?.change ?? 0,
				changePercent: quote?.changePercent ?? 0,
				value,
				costBasis,
				unrealizedPnl,
				unrealizedPnlPercent: costBasis > 0 ? (unrealizedPnl / costBasis) * 100 : 0
			};
		});
	});

	const totalValue = $derived(holdings.reduce((s, h) => s + h.value, 0));
	const totalCost = $derived(holdings.reduce((s, h) => s + h.costBasis, 0));
	const totalChange = $derived(holdings.reduce((s, h) => s + h.change * h.shares, 0));
	const totalChangePercent = $derived(
		totalCost > 0 ? ((totalValue - totalCost) / totalCost) * 100 : 0
	);

	const cash = $derived(portfolio.data?.cash ?? 0);
	const loading = $derived(portfolio.isPending || (positions.length > 0 && quotes.isPending));
	const error = $derived(portfolio.error?.message ?? quotes.error?.message ?? null);
	const isDemo = $derived(
		positions.length > 0 && Object.keys(quoteMap).filter((k) => !k.startsWith('_')).length === 0 && !quotes.isPending
	);

	async function refetch() {
		await Promise.all([portfolio.refetch(), quotes.refetch()]);
	}

	return {
		portfolio,
		quotes,
		get holdings() { return holdings; },
		get totalValue() { return totalValue; },
		get totalCost() { return totalCost; },
		get totalChange() { return totalChange; },
		get totalChangePercent() { return totalChangePercent; },
		get cash() { return cash; },
		get loading() { return loading; },
		get error() { return error; },
		get isDemo() { return isDemo; },
		refetch
	};
}
