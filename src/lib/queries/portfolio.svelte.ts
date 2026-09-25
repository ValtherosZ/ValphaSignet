import { createQuery, type CreateQueryResult } from '@tanstack/svelte-query';
import { createAuthQuery } from '$lib/queries/create-auth-query';
import { queryKeys } from '$lib/queries/keys';
import { isMarketOpen, hasCryptoSymbols } from '$lib/market-hours';
import { POLL } from '$lib/config/polling';
import { useAuth } from '$lib/auth/clerk.svelte';
import { fetchEngineQuotes } from '$lib/engine-fetch';
import { useLiveQuotes } from '$lib/live/use-live-quotes.svelte';
import { liveStatusRef } from '$lib/live/live-status';
import { untrack } from 'svelte';
import { CircuitOpenError, QuotesAuthError, QuotesUnavailableError } from '$lib/queries/quote-errors';
import { ApiError } from '$lib/api-client';
import { reportDiagnostic } from '$lib/diagnostics';
import type { Asset, ClosedTrade, Strategy } from '$lib/db/types';

// ---- Wire types matching the SvelteKit BFF responses -----------------------

export interface PortfolioResponse {
	positions: Asset[];
	closedTrades: ClosedTrade[];
	strategies: Strategy[];
	cash: number;
	/** Last-known quotes embedded server-side by the BFF (best-effort). */
	quotes?: QuotesResponse;
	/** A wallet/positions READ failed server-side — `cash`/`positions` may be
	 *  zero-by-default, not truth. Surface a retry banner; don't render $0. */
	degraded?: boolean;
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
	/** Server flagged a wallet/positions READ failure — `cash`/`positions`
	 *  may be zero-by-default, not truth. Show the retry banner. */
	degraded: boolean;
	/** Positions exist but no quotes resolved yet — show placeholder values. */
	isDemo: boolean;
	/** True once any real quote data is available (embedded or live). */
	quotesLoaded: boolean;
	/** Live WS trade prices per symbol (only while the US market is open). */
	livePrices: Readonly<Record<string, number>>;
	/** Live stream connection state ('open' means the stream is active). */
	liveStatus: 'idle' | 'connecting' | 'open' | 'closed';
	refetch: () => Promise<void>;
}

// ---- Fetchers --------------------------------------------------------------

async function fetchPortfolio(): Promise<PortfolioResponse> {
	// SDK transport: ApiError carries status + server message.
	const { bff } = await import('$lib/api-client/index');
	return bff<PortfolioResponse>('/api/assets');
}

/**
 * Worker-first portfolio read (always-warm edge, no Vercel cold start); falls
 * back to the BFF `/api/assets` when the gateway isn't configured, the caller
 * isn't signed in, or it errors. Same response shape either way.
 */
async function fetchPortfolioWorker(token: string | null): Promise<PortfolioResponse> {
	// SDK transport: worker-first with BFF fallback — one typed path replacing
	// the hand-rolled duplicate (same shape from either surface).
	const { withFallback } = await import('$lib/api-client/index');
	// 6s budget (not the 10s default): a cold worker must hand off to the BFF
	// fallback quickly — worst-case boot goes from ~60s of shimmer to ~13s.
	return withFallback<PortfolioResponse>('/assets', token, '/api/assets', { timeoutMs: 6_000 });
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
	const auth = useAuth();
	return createAuthQuery<PortfolioResponse>((userId) => ({
		queryKey: queryKeys.portfolio.assets(),
		queryFn: async () => {
			// `userId` is in scope so the fetcher can be user-scoped, but the
			// BFF reads auth from Clerk's cookie directly. The explicit arg is
			// useful for logging or future server-side gateway calls.
			void userId;
			const token = await auth.getToken();
			return fetchPortfolioWorker(token);
		},
		staleTime: 120_000,
		retry: 1
	}));
}

// ---- Circuit breaker for the edge gateway -------------------------------
// After 3 consecutive HARD failures, stop polling for 2 minutes to avoid
// hammering a sick worker. Two cold-start refinements (the "data frozen for
// minutes after a deploy" reports):
//   1. TRANSIENT statuses (429 rate-limited, 503 cold/overloaded) NEVER
//      count toward the trip. They mean the gateway is doing its job —
//      backing off via the budget DO or still warming up — and counting
//      them froze every client that happened to boot inside a cold window
//      behind a perfectly healthy edge.
//   2. Half-open re-trips are capped: after MAX_PROBE_FAILURES failed
//      cooldown-expiry probes, the breaker stops freezing entirely and
//      degrades to live polling — the UI surfaces real errors and data
//      keeps retrying at normal cadence (the gateway's own rate limiter +
//      budget DO bound the load), instead of an endless freeze loop when
//      the edge is up-but-degraded for a long stretch.
type CircuitState = 'closed' | 'open' | 'probing';
let state: CircuitState = 'closed';
let openUntil = 0;
let consecutiveFailures = 0;
let probeFailures = 0;
const CIRCUIT_THRESHOLD = 3;
const CIRCUIT_COOLDOWN_MS = 120_000; // 2 min
const MAX_PROBE_FAILURES = 2;

/** Transient gateway states — ride the normal poll cadence, never trip. */
function isTransientQuoteError(err: unknown): boolean {
	// 200-with-missing IS the cold-start signal: the gateway swallows budget
	// contention + D1 read failures into `missing` (never 429/503 at the HTTP
	// layer), so QuotesUnavailableError is what a cold edge actually looks
	// like client-side — tripping on it re-froze every booting client.
	if (err instanceof QuotesUnavailableError) return true;
	return err instanceof ApiError && (err.status === 429 || err.status === 503);
}

export function isCircuitOpen(): boolean {
	if (state === 'open' && Date.now() >= openUntil) {
		// Half-open: allow one probe request through.
		state = 'probing';
	}
	return state === 'open';
}

function recordSuccess() {
	state = 'closed';
	openUntil = 0;
	consecutiveFailures = 0;
	probeFailures = 0;
}

function recordFailure(err?: unknown): void {
	// 429 / 503 = gateway working as designed (see header note). The poll
	// still backs off naturally — these just must not feed the trip count.
	if (err !== undefined && isTransientQuoteError(err)) return;
	if (state === 'probing') {
		// A failed cooldown-expiry probe: re-open, until the cap.
		probeFailures += 1;
		if (probeFailures > MAX_PROBE_FAILURES) {
			// Degrade: breaker stays open-circuit (polling resumes at normal
			// cadence), failures visible in the UI, recovery automatic on the
			// next success. Never freeze again this failure-streak.
			state = 'closed';
			consecutiveFailures = 0;
			probeFailures = 0;
			reportDiagnostic(
				'circuit-open',
				`${MAX_PROBE_FAILURES + 1} failed probes — degrading to live polling instead of freezing`
			);
			return;
		}
		consecutiveFailures = CIRCUIT_THRESHOLD; // re-open immediately
	} else {
		consecutiveFailures += 1;
	}
	if (consecutiveFailures >= CIRCUIT_THRESHOLD) {
		state = 'open';
		openUntil = Date.now() + CIRCUIT_COOLDOWN_MS;
		// Self-report the trip — previously silent, so the 2-min "frozen data"
		// state left zero server-side trace. Throttled 5 min/kind by the
		// reporter; also covers 429 storms (they trip the same breaker).
		reportDiagnostic(
			'circuit-open',
			`gateway circuit open after ${consecutiveFailures} consecutive quote failures — polling paused ${CIRCUIT_COOLDOWN_MS / 1000}s`
		);
	}
}

// ---- Global symbol registry -----------------------------------------------
// Collects getters from ALL active useQuotes callers. Each caller's symbols
// are computed inside createQuery's reactive callback (not in a separate
// $effect), so the union is always fresh without writing to $state — which
// would cause an effect_update_depth_exceeded loop.
//
// The Map is plain JS (non-reactive). Adding/removing getters does NOT
// trigger Svelte reactivity; the reactivity comes from each getter's own
// reactive deps (portfolio.data, watchlist.data, etc.) being read inside
// the createQuery callback.
const quoteGetters = new Map<number, () => string[]>();
let nextGetterId = 0;

/**
 * Quotes query. Polls at market-aware cadence: fast during US cash session,
 * slow when closed.
 *
 * Takes a symbol accessor so consumers can pass a `$derived` array (e.g. symbols
 * pulled from a portfolio query) and have the query key update reactively.
 *
 * **Deduplication:** the caller's getter is registered in a module-level Map.
 * The createQuery callback computes the **global union** of ALL registered
 * getters, so every active `useQuotes` caller shares one TanStack Query key
 * → one Worker request.
 *
 * **Edge gateway:** quotes are fetched directly from the Cloudflare Worker at
 * `${VITE_WORKER_URL}/quotes/batch` with a Clerk session JWT bearer (see the
 * legacy-named `engine-fetch.ts` helper). The Worker owns the Cache API → D1 →
 * Finnhub cascade.
 * Disabled until signed in; TanStack `retry` handles transient failures.
 *
 * **Circuit breaker:** after 3 consecutive failures, polling pauses for 2 min
 * to avoid hammering a down worker. The QuoteErrorBanner surfaces the outage.
 * `useAuth()` is called here (component-init scope) per the
 * `useClerkContext` constraint.
 */
export function useQuotes(getSymbols: () => string[]): CreateQueryResult<QuotesResponse> {
	const auth = useAuth();
	const id = nextGetterId++;

	$effect(() => {
		quoteGetters.set(id, getSymbols);
		return () => {
			quoteGetters.delete(id);
		};
	});

	return createQuery<QuotesResponse>(() => {
		const symbols = [...new Set(
			[...quoteGetters.values()]
				.flatMap((g) => g())
				.map((s) => s.toUpperCase())
		)].sort();
		return {
			queryKey: queryKeys.quotes.bySymbols(symbols),
		queryFn: async () => {
			if (symbols.length === 0) return {};
			// Defensive: refetch() bypasses `enabled`, so keep the signed-out
			// guard here. The normal path never runs while signed out.
			if (!auth.isSignedIn) return {};
			if (isCircuitOpen()) throw new CircuitOpenError();
			// Token mint failures (Clerk outage / network) must feed the circuit
			// breaker so the poll backs off instead of hammering — previously a
			// failed mint errored the query silently and prices froze until
			// manual reload.
			let token: string | null = null;
			try {
				token = await auth.getToken();
			} catch {
				// Token-mint failures (Clerk outage / network) stay HARD failures:
				// no status to classify, and Clerk trouble is not transient load.
				recordFailure();
				throw new QuotesAuthError();
			}
			// Signed in but tokenless (Clerk still loading / mint failed):
			// surface it, don't cache an empty map as success.
			if (!token) {
				recordFailure();
				throw new QuotesAuthError();
			}
			try {
				const result = await fetchEngineQuotes(symbols, token);
				recordSuccess();
				return result;
			} catch (err) {
				// The error classifies the failure: 429/503 (rate-limited / cold
				// edge) are transient and exempt from the trip count.
				recordFailure(err);
				throw err;
			}
		},
			// Gate on auth too: without this, the query could run before Clerk
			// reports the session (isSignedIn=false → empty result cached as
			// success) — the original "Loading live prices…" freeze. Reading
			// `auth.isSignedIn` here makes Svelte re-evaluate the options the
			// moment Clerk resolves, starting the fetch properly.
			enabled: symbols.length > 0 && auth.isSignedIn,
			staleTime: POLL.quotesOpen,
			refetchInterval: () => {
				if (isCircuitOpen()) return CIRCUIT_COOLDOWN_MS;
				// Crypto trades 24/7 — Coinbase WS is primary; relax to 30s while
				// the stream is healthy and tighten to 10s only when degraded
				// (drop/unlisted-pair fallback; Yahoo TTL is 10s to match).
				if (hasCryptoSymbols(symbols)) {
					return liveStatusRef.status === 'open' ? POLL.quotesOpen : POLL.quotesCrypto;
				}
				// Stocks-only: relax to 30 min when the US session is closed —
				// close-settlement + rollover still land, request volume drops 6×.
				if (!isMarketOpen()) return POLL.quotesStocksClosed;
				// WS healthy → the stream covers tick-by-tick prices; the poll
				// only refreshes prev-close/change context. WS degraded (down /
				// connecting / idle) → tighten to the fallback cadence so prices
				// still move without the stream.
				return liveStatusRef.status === 'open' ? POLL.quotesOpen : POLL.quotesFallback;
			},
			// Tab-switch refresh (overrides the global refetchOnWindowFocus:false).
			refetchOnWindowFocus: true,
			// Deliberate failure states (circuit cooldown, authless, provider
			// outage) must not burn retry attempts — the poll interval
			// re-probes. Transient failures retry like before (2 attempts).
			retry: (failureCount: number, error: unknown) =>
				!(
					error instanceof CircuitOpenError ||
					error instanceof QuotesAuthError ||
					error instanceof QuotesUnavailableError
				) && failureCount < 2,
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

	// Live WS trade stream (US market hours only). Trades update `price`
	// tick-by-tick; `change`/`changePercent` are recomputed below from the
	// last polled `previousClose`. Last-known prices are kept after the close.
	const live = useLiveQuotes(() => actualSymbols);

	// Rehydrate on stream drop: when the WS goes open → closed (network blip,
	// gateway restart), trades missed during the gap are backfilled by ONE
	// immediate REST refetch instead of waiting for the next poll tick.
	// `live.status` is the only reactive read; the refetch runs untracked so
	// its data update can't loop this effect.
	let liveWasOpen = false;
	$effect(() => {
		const s = live.status;
		const dropped = liveWasOpen && s === 'closed';
		liveWasOpen = s === 'open';
		if (dropped) untrack(() => void quotes.refetch());
	});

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
			const livePrice = live.prices[pos.symbol];
			// Prefer the live trade price; fall back to polled quote, then cost.
			const hasLive = typeof livePrice === 'number';
			const price = hasLive ? livePrice : (quote?.price ?? pos.average_cost);
			const costBasis = pos.average_cost * pos.quantity;
			const value = price * pos.quantity;
			const unrealizedPnl = value - costBasis;
			// When we have a live trade, recompute today's change vs the last
			// polled previous close so the P&L tracks the live mark. Otherwise
			// use the polled quote's day change.
			const prevClose = quote?.previousClose;
			const change = hasLive && prevClose ? price - prevClose : (quote?.change ?? 0);
			const changePercent = hasLive && prevClose
				? (change / prevClose) * 100
				: (quote?.changePercent ?? 0);
			// Positions opened TODAY show P&L from the entry price (not the
			// full day's move — you didn't hold since market open). Positions
			// from prior days show the full day's change.
			const isOpenedToday = pos.created_at?.slice(0, 10) === new Date().toISOString().slice(0, 10);
			return {
				id: pos.id,
				symbol: pos.symbol,
				name: pos.name ?? pos.symbol,
				shares: pos.quantity,
				price,
				change,
				changePercent,
				todayPnl: isOpenedToday
					? (price - pos.average_cost) * pos.quantity
					: change * pos.quantity,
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
	const totalChange = $derived(holdings.reduce((s, h) => s + h.todayPnl, 0));
	// % change vs the PREVIOUS value (current − today's P&L). Guard the
	// denominator itself: a portfolio whose entire value is today's gain
	// would divide by zero (Infinity/NaN in the header card).
	const todayChangePercent = $derived.by(() => {
		const prevValue = holdingsValue - totalChange;
		return prevValue > 0 ? (totalChange / prevValue) * 100 : 0;
	});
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
	// Server flagged a wallet/positions READ failure — cash/positions may be
	// zero-by-default rather than truth. The dashboard shows a retry banner.
	const degraded = $derived(portfolio.data?.degraded ?? false);
	const isDemo = $derived(positions.length > 0 && Object.keys(quoteMap).length === 0 && !quotes.isPending);
	const quotesLoaded = $derived(Object.keys(quoteMap).length > 0);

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
		get todayChangePercent() { return todayChangePercent; },
		get totalPnlPercent() { return totalPnlPercent; },
		get cash() { return cash; },
		get loading() { return loading; },
		get portfolioLoading() { return portfolioLoading; },
		get error() { return error; },
		get quotesError() { return quotesError; },
		get degraded() { return degraded; },
		get isDemo() { return isDemo; },
		get quotesLoaded() { return quotesLoaded; },
		get livePrices() { return live.prices; },
		get liveStatus() { return live.status; },
		refetch
	};
}
