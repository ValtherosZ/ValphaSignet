/**
 * Typed quote-fetch errors. Leaf module (no imports) so both the query layer
 * (portfolio.svelte.ts) and the transport (engine-fetch.ts) can share the
 * classes without a runtime import cycle.
 *
 * All three share one contract: they are *deliberate* failure states, not
 * transient ones — the quotes query's `retry` skips them (the poll interval
 * re-probes) and the UI surfaces them via `quotesError` (QuoteErrorBanner +
 * "showing last-known values") instead of an endless "Loading live prices…".
 *
 * Background: every one of these used to be a silent empty-success (`return
 * {}`), which TanStack cached as good data — wiping cached quotes, hiding the
 * error, and freezing the dashboard until a hard refresh reset in-memory
 * state.
 */

/** Gateway circuit breaker open — fetches paused during the cooldown. */
export class CircuitOpenError extends Error {
	constructor() {
		super('gateway circuit open — quote fetches paused, retrying after cooldown');
		this.name = 'CircuitOpenError';
	}
}

/** Signed in but no auth token — Clerk client not ready or token mint failed. */
export class QuotesAuthError extends Error {
	constructor() {
		super('no auth token available for the quotes request');
		this.name = 'QuotesAuthError';
	}
}

/** Gateway returned none of the requested symbols (no cache, provider failed). */
export class QuotesUnavailableError extends Error {
	readonly missing: string[];
	constructor(missing: string[]) {
		super(`live prices unavailable — no data for ${missing.length} symbol${missing.length === 1 ? '' : 's'}`);
		this.name = 'QuotesUnavailableError';
		this.missing = missing;
	}
}
