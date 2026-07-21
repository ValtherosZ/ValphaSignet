/**
 * Global Finnhub budget gate — a single-shard Durable Object.
 *
 * Finnhub's free tier is ~60 calls/min. The Worker fans out across many
 * isolates, so an in-isolate semaphore cannot enforce a global budget. This
 * DO is the single source of truth: every Finnhub call `acquire`s here and
 * `release`s when done.
 *
 * Two controls (mirrors engine `sources/finnhub.rs` + BFF `warm.ts` budgets):
 *   - **Concurrency cap** (`MAX_CONCURRENT`): a *blocking* semaphore. Calls
 *     beyond the cap queue and resume as in-flight calls `release`. Drained
 *     on every release — no timer required (releases always happen).
 *   - **Token bucket** (`CAPACITY` / `REFILL_PER_SEC`): non-blocking rate
 *     limit. When empty, `acquire` returns `429 Retry-After` and the provider
 *     backs off with jitter. Refilled lazily on each acquire/release.
 *
 * Together they coordinate the warm cron and user serving across all isolates
 * so the two never blow the Finnhub quota simultaneously.
 */
import { DurableObject } from 'cloudflare:workers';

const MAX_CONCURRENT = 50;
/** Token capacity — leaves headroom under the 60/min free tier. */
const CAPACITY = 55;
/** Sustained refill (~54/min < 60). */
const REFILL_PER_SEC = 0.9;

interface AcquireResult {
	granted: boolean;
	retryAfterMs?: number;
}

export class FinnhubBudgetDO extends DurableObject {
	private inFlight = 0;
	private tokens = CAPACITY;
	private lastRefill = Date.now();
	private waiters: Array<() => void> = [];

	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		if (req.method === 'POST' && url.pathname === '/acquire') {
			const nParam = url.searchParams.get('n');
			if (nParam) {
				// Batch path — non-blocking, returns granted count (may be < n when
				// the budget is tight). Caller fans out only `granted` HTTP calls.
				const n = Math.max(1, Math.min(64, Number(nParam) || 1));
				return Response.json({ granted: this.acquireBatch(n) });
			}
			// Single path — blocking (queues on concurrency), existing 200/429 protocol.
			const res = await this.acquire();
			if (res.granted) return new Response('ok', { status: 200 });
			return new Response('throttled', {
				status: 429,
				headers: { 'Retry-After': String(Math.ceil((res.retryAfterMs ?? 1000) / 1000)) }
			});
		}
		if (req.method === 'POST' && url.pathname === '/release') {
			const nParam = url.searchParams.get('n');
			this.release(nParam ? Math.max(1, Math.min(64, Number(nParam) || 1)) : 1);
			return new Response('ok', { status: 200 });
		}
		return new Response('Not found', { status: 404 });
	}

	private refill(): void {
		const now = Date.now();
		const elapsedSec = (now - this.lastRefill) / 1000;
		this.tokens = Math.min(CAPACITY, this.tokens + elapsedSec * REFILL_PER_SEC);
		this.lastRefill = now;
	}

	/** Seconds until at least one token is available, clamped to [0.1, 5]. */
	private retryAfterMs(): number {
		const need = Math.max(0, 1 - this.tokens);
		return Math.min(5000, Math.max(100, (need / REFILL_PER_SEC) * 1000));
	}

	private async acquire(): Promise<AcquireResult> {
		this.refill();
		// Rate: no token -> back off (non-blocking).
		if (this.tokens < 1) {
			return { granted: false, retryAfterMs: this.retryAfterMs() };
		}
		// Concurrency room -> grant immediately.
		if (this.inFlight < MAX_CONCURRENT) {
			this.tokens -= 1;
			this.inFlight += 1;
			return { granted: true };
		}
		// Concurrency full -> block until a release drains and accounts for us.
		await new Promise<void>((resolve) => this.waiters.push(resolve));
		return { granted: true };
	}

	/**
	 * Non-blocking batch acquire: grants up to `n`, limited by available tokens
	 * and concurrency headroom. Returns the count actually granted (may be 0).
	 * Unlike the single `acquire`, this never queues — leftover demand simply
	 * stays un-served, which the quotes cascade maps to "missing".
	 */
	private acquireBatch(n: number): number {
		this.refill();
		const byToken = Math.floor(this.tokens);
		const byConc = MAX_CONCURRENT - this.inFlight;
		const grant = Math.max(0, Math.min(n, byToken, byConc));
		if (grant > 0) {
			this.tokens -= grant;
			this.inFlight += grant;
		}
		return grant;
	}

	private release(n = 1): void {
		this.inFlight = Math.max(0, this.inFlight - n);
		this.drain();
	}

	/** Grant queued waiters while capacity + tokens allow. */
	private drain(): void {
		while (this.waiters.length > 0) {
			this.refill();
			if (this.inFlight < MAX_CONCURRENT && this.tokens >= 1) {
				this.tokens -= 1;
				this.inFlight += 1;
				this.waiters.shift()!();
			} else {
				break;
			}
		}
	}
}
