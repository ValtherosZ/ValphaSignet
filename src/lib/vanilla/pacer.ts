/**
 * Vanilla (framework-agnostic) pacing helpers built on `@tanstack/pacer`.
 *
 * Two layers are exposed:
 *  - **Factories** (`debounce`, `debounceAsync`, `throttle`, `throttleAsync`,
 *    `rateLimit`, `rateLimitAsync`) — thin wrappers returning a uniform
 *    `{ call, cancel/abort, flush/reset, instance }` handle for the common cases.
 *  - **Classes** (re-exported: `Debouncer`, `Throttler`, `RateLimiter`, `Queuer`,
 *    `Batcher` + the `Async*` variants and `AsyncRetryer`) plus their option
 *    types — for stateful/advanced use where you need direct access to state,
 *    `setOptions`, retry config, etc.
 *
 * Usable anywhere: Svelte components, the Lit web-components, Hono routes, or
 * plain TS — no framework dependency. The underlying library only pulls in
 * `@tanstack/store`.
 *
 * Note on shapes: `RateLimiter`/`AsyncRateLimiter` have no `flush`/`cancel`
 * (rate limiting is a windowed gate, not a queued delay), so their handles
 * expose `reset`/`abort` instead. Every handle also exposes the raw `instance`
 * as an escape hatch.
 */

import {
	Debouncer,
	Throttler,
	RateLimiter,
	AsyncDebouncer,
	AsyncThrottler,
	AsyncRateLimiter,
	Queuer,
	Batcher,
	AsyncQueuer,
	AsyncBatcher,
	AsyncRetryer
} from '@tanstack/pacer';
import type {
	AnyFunction,
	AnyAsyncFunction,
	DebouncerOptions,
	ThrottlerOptions,
	RateLimiterOptions,
	AsyncDebouncerOptions,
	AsyncThrottlerOptions,
	AsyncRateLimiterOptions
} from '@tanstack/pacer';

/** Sync pacing handle (debounce/throttle). */
export interface Pacer<TFn extends AnyFunction> {
	/** Invoke the wrapped function with pacing applied. */
	call: (...args: Parameters<TFn>) => void;
	/** Run any pending invocation immediately. */
	flush: () => void;
	/** Cancel any pending invocation. */
	cancel: () => void;
	/** Raw underlying pacer instance (escape hatch for state, setOptions, …). */
	instance: Debouncer<TFn> | Throttler<TFn>;
}

/** Rate-limit handle. `call` reports whether the execution was allowed. */
export interface RatePacer<TFn extends AnyFunction> {
	/** Invoke the wrapped function. Returns `true` if it ran within the limit. */
	call: (...args: Parameters<TFn>) => boolean;
	/** Reset the limiter's window counters. */
	reset: () => void;
	/** Raw underlying `RateLimiter` instance. */
	instance: RateLimiter<TFn>;
}

/** Async pacing handle (debounce/throttle). */
export interface AsyncPacer<TFn extends AnyAsyncFunction> {
	/** Invoke the wrapped function; resolves with its result once it runs. */
	call: (...args: Parameters<TFn>) => Promise<ReturnType<TFn> | undefined>;
	/** Run any pending invocation immediately and await its result. */
	flush: () => Promise<ReturnType<TFn> | undefined>;
	/** Cancel any pending invocation. */
	cancel: () => void;
	/** Abort an in-flight invocation via the underlying `AbortSignal`. */
	abort: () => void;
	/** Raw underlying async pacer instance. */
	instance: AsyncDebouncer<TFn> | AsyncThrottler<TFn>;
}

/** Async rate-limit handle. */
export interface AsyncRatePacer<TFn extends AnyAsyncFunction> {
	/** Invoke the wrapped function; resolves once it runs within the limit. */
	call: (...args: Parameters<TFn>) => Promise<ReturnType<TFn> | undefined>;
	/** Reset the limiter's window counters. */
	reset: () => void;
	/** Abort an in-flight invocation via the underlying `AbortSignal`. */
	abort: () => void;
	/** Raw underlying `AsyncRateLimiter` instance. */
	instance: AsyncRateLimiter<TFn>;
}

/**
 * Create a debounced function: `fn` runs only after `waitMs` of quiet.
 * Each new call during the wait resets the timer (last value wins).
 */
export function debounce<TFn extends AnyFunction>(
	fn: TFn,
	waitMs: number,
	opts: Omit<DebouncerOptions<TFn>, 'wait'> = {}
): Pacer<TFn> {
	const d = new Debouncer<TFn>(fn, { ...opts, wait: waitMs });
	return {
		call: (...args) => d.maybeExecute(...args),
		flush: () => d.flush(),
		cancel: () => d.cancel(),
		instance: d
	};
}

/**
 * Create a throttled function: `fn` runs at most once per `waitMs`.
 * Use `opts.leading`/`opts.trailing` (both default `true` here) to tune edges.
 */
export function throttle<TFn extends AnyFunction>(
	fn: TFn,
	waitMs: number,
	opts: Omit<ThrottlerOptions<TFn>, 'wait'> = {}
): Pacer<TFn> {
	const t = new Throttler<TFn>(fn, { ...opts, wait: waitMs });
	return {
		call: (...args) => t.maybeExecute(...args),
		flush: () => t.flush(),
		cancel: () => t.cancel(),
		instance: t
	};
}

/**
 * Create a rate-limited function: at most `config.limit` runs per `config.window`.
 * `windowType` defaults to `'fixed'`; use `'sliding'` for a rolling window.
 */
export function rateLimit<TFn extends AnyFunction>(
	fn: TFn,
	config: Omit<RateLimiterOptions<TFn>, 'windowType'> & { windowType?: 'fixed' | 'sliding' }
): RatePacer<TFn> {
	const r = new RateLimiter<TFn>(fn, { windowType: 'fixed', ...config });
	return {
		call: (...args) => r.maybeExecute(...args),
		reset: () => r.reset(),
		instance: r
	};
}

/** Async debounce — supports promises, retry, and abort. `call` awaits the result. */
export function debounceAsync<TFn extends AnyAsyncFunction>(
	fn: TFn,
	waitMs: number,
	opts: Omit<AsyncDebouncerOptions<TFn>, 'wait'> = {}
): AsyncPacer<TFn> {
	const d = new AsyncDebouncer<TFn>(fn, { ...opts, wait: waitMs });
	return {
		call: (...args) => d.maybeExecute(...args),
		flush: () => d.flush(),
		cancel: () => d.cancel(),
		abort: () => d.abort(),
		instance: d
	};
}

/** Async throttle — supports promises, retry, and abort. `call` awaits the result. */
export function throttleAsync<TFn extends AnyAsyncFunction>(
	fn: TFn,
	waitMs: number,
	opts: Omit<AsyncThrottlerOptions<TFn>, 'wait'> = {}
): AsyncPacer<TFn> {
	const t = new AsyncThrottler<TFn>(fn, { ...opts, wait: waitMs });
	return {
		call: (...args) => t.maybeExecute(...args),
		flush: () => t.flush(),
		cancel: () => t.cancel(),
		abort: () => t.abort(),
		instance: t
	};
}

/** Async rate limit — supports promises, retry, and abort. `call` awaits the result. */
export function rateLimitAsync<TFn extends AnyAsyncFunction>(
	fn: TFn,
	config: Omit<AsyncRateLimiterOptions<TFn>, 'windowType'> & { windowType?: 'fixed' | 'sliding' }
): AsyncRatePacer<TFn> {
	const r = new AsyncRateLimiter<TFn>(fn, { windowType: 'fixed', ...config });
	return {
		call: (...args) => r.maybeExecute(...args),
		reset: () => r.reset(),
		abort: () => r.abort(),
		instance: r
	};
}

/** Shared presets used across the app (consistency for future refactors). */
export const SEARCH_DEBOUNCE_MS = 250;
export const LIVE_THROTTLE_MS = 100;
/** Yahoo Finance request budget (replaces the old hardcoded `await delay(500)`). */
export const YF_RATE_LIMIT = { limit: 2, window: 1000, windowType: 'fixed' } as const;

// Full-power re-exports: construct the pacer classes directly when you need
// state inspection, `setOptions`, custom retry, batching, or queuing.
export {
	Debouncer,
	Throttler,
	RateLimiter,
	Queuer,
	Batcher,
	AsyncDebouncer,
	AsyncThrottler,
	AsyncRateLimiter,
	AsyncQueuer,
	AsyncBatcher,
	AsyncRetryer
};
export type {
	AnyFunction,
	AnyAsyncFunction,
	DebouncerOptions,
	ThrottlerOptions,
	RateLimiterOptions,
	AsyncDebouncerOptions,
	AsyncThrottlerOptions,
	AsyncRateLimiterOptions
};
