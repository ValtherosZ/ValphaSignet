/**
 * Global Finnhub budget gate — a single-shard Durable Object.
 *
 * Finnhub's free tier is ~60 calls/min. The Worker fans out across many
 * isolates, so an in-isolate semaphore cannot enforce a global budget. This
 * DO is the single source of truth: every Finnhub call `acquire`s here and
 * `release`s when done.
 *
 * Two controls coordinate the Worker and BFF warm budgets:
 *   - **Concurrency cap** (`MAX_CONCURRENT`): a *blocking* semaphore. Calls
 *     beyond the cap queue and resume as slots release. Drained on every
 *     release/lease-reclaim; waiters past their caller `deadline` are dropped
 *     WITHOUT granting (an abandoned caller would never release the grant).
 *   - **Token bucket** (`CAPACITY` / `REFILL_PER_SEC`): non-blocking rate
 *     limit. When empty, `acquire` returns `429 Retry-After` and the provider
 *     backs off with jitter. Refilled lazily on each acquire/release.
 *
 * Together they coordinate the warm cron and user serving across all isolates
 * so the two never blow the Finnhub quota simultaneously.
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

const MAX_CONCURRENT = 50;
/** Token capacity — leaves headroom under the 60/min free tier. */
const CAPACITY = 55;
/** Sustained refill (~54/min < 60). */
const REFILL_PER_SEC = 0.9;

interface AcquireResult {
	granted: boolean;
	retryAfterMs?: number;
}

/** A queued single-acquire waiter. `deadline` is epoch ms after which the
 *  caller has stopped waiting (acquire-race timeout) — drain drops expired
 *  waiters WITHOUT granting, so an abandoned caller no longer leaks the
 *  slot+token its drain-grant would have consumed (it never releases). */
interface Waiter {
	wake: () => void;
	deadline: number;
}

export class FinnhubBudgetDO extends DurableObject {
	// Visible deploy/eviction resume: the bucket silently drops to half tank
	// on every (re)start — mid-market that's a capacity cliff nobody could see
	// in logs (P1-3). One line per restart.
	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		console.warn(`[budget-do] DO (re)started — token bucket resumed at half tank (${FinnhubBudgetDO.RESUME_TOKENS}/${CAPACITY})`);
	}
	/**
	 * Resume conservatively after a DO restart/eviction: this bucket is
	 * in-memory (no storage writes on the hot path), so it has no memory of
	 * tokens spent before the restart. Seeding at CAPACITY would grant a
	 * fresh 55-token burst ON TOP of calls already made against Finnhub in
	 * the same window — the exact quota breach the bucket exists to prevent.
	 * Half tank balances the two failure modes: a post-deploy cold start
	 * (eviction) must still serve the serving-path burst without 429-storming
	 * every booting client, while 27 instant + 0.9/s refill still can't
	 * overshoot the minute by much even if the pre-restart minute was fully
	 * spent. Clients treat 429 as transient (exempt from the circuit
	 * breaker), so the residual risk here is latency, not freezes.
	 */
	private static readonly RESUME_TOKENS = Math.floor(CAPACITY * 0.5);
	/**
	 * One timestamp per granted concurrency slot. `leases.length` IS the
	 * in-flight count (grant = push, release = splice-oldest). Per-lease ages
	 * replace the old single `lastAcquireAt` gate: that gate was refreshed by
	 * EVERY grant, so under sustained load the 60s gap never elapsed and
	 * caller-isolate deaths accumulated to MAX_CONCURRENT, stalling all
	 * waiters until DO eviction (the 2026-09-25-incident failure class).
	 * The sweep runs on every acquire/batch/release — cheap (≤50 entries) —
	 * so leaked slots are reclaimed the moment the next caller arrives; no
	 * alarm is needed because a leak only matters when demand shows up.
	 */
	private leases: number[] = [];
	/**
	 * Max age of a lease before its slot is considered LEAKED (caller isolate
	 * died between acquire and release) and reclaimed. Callers hold tokens
	 * for single Finnhub round-trips (~4s timeout), so 60s is ~15x headroom —
	 * real calls release long before this fires.
	 */
	private static readonly LEASE_MAX_AGE_MS = 60_000;
	/** Default block window for a queued waiter without an explicit deadline. */
	private static readonly WAITER_TIMEOUT_MS = 10_000;
	/** Token bucket — see RESUME_TOKENS for the post-restart seeding note. */
	private tokens = FinnhubBudgetDO.RESUME_TOKENS;
	private lastRefill = Date.now();
	private waiters: Waiter[] = [];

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
		// `deadline` (epoch ms) lets the caller bound its own wait: drain drops
		// expired waiters without granting (the caller has moved on — granting
		// would leak the slot AND the token, since the caller never releases).
		const deadline =
			Number(url.searchParams.get('deadline')) || Date.now() + FinnhubBudgetDO.WAITER_TIMEOUT_MS;
		const res = await this.acquire(deadline);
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

	private async acquire(deadline: number): Promise<AcquireResult> {
		this.sweepLeakedSlots();
		this.refill();
		// Rate: no token -> back off (non-blocking).
		if (this.tokens < 1) {
			return { granted: false, retryAfterMs: this.retryAfterMs() };
		}
		// Concurrency room -> grant immediately.
		if (this.leases.length < MAX_CONCURRENT) {
			this.tokens -= 1;
			this.leases.push(Date.now());
			return { granted: true };
		}
		// Concurrency full -> block until drain() grants us (it does the
		// accounting — tokens/slot/lease — so expired waiters skip it cleanly).
		// Bounded twice: by our own timer (DO-side reject, mirrors the caller's
		// race) and by drain() dropping us once `deadline` passes. Dead-isolate
		// leases are reclaimed by sweepLeakedSlots so the queue keeps draining.
		const waitMs = Math.max(0, Math.min(deadline, Date.now() + FinnhubBudgetDO.WAITER_TIMEOUT_MS) - Date.now());
		await new Promise<void>((resolve, reject) => {
			const timer = setTimeout(() => {
				const i = this.waiters.findIndex((w) => w.wake === wake);
				if (i !== -1) this.waiters.splice(i, 1);
				reject(new Error('budget waiter timeout'));
			}, waitMs);
			const wake = () => {
				clearTimeout(timer);
				resolve();
			};
			this.waiters.push({ wake, deadline });
		});
		return { granted: true };
	}

	/**
	 * Reclaim individual leases older than LEASE_MAX_AGE_MS — these can only
	 * be caller-isolate deaths (real calls release in ~4s). Runs on EVERY
	 * acquire/batch/release: under load the old single-timestamp gate never
	 * fired; per-lease ages make reclamation independent of traffic gaps.
	 */
	private sweepLeakedSlots(): void {
		if (this.leases.length === 0) return;
		const now = Date.now();
		const alive = this.leases.filter((t) => now - t < FinnhubBudgetDO.LEASE_MAX_AGE_MS);
		const reclaimed = this.leases.length - alive.length;
		if (reclaimed === 0) return;
		this.leases = alive;
		console.warn(`[budget-do] reclaimed ${reclaimed} leaked slot(s), ${alive.length} live`);
		this.drain();
	}

	/**
	 * Non-blocking batch acquire: grants up to `n`, limited by available tokens
	 * and concurrency headroom. Returns the count actually granted (may be 0).
	 * Unlike the single `acquire`, this never queues — leftover demand simply
	 * stays un-served, which the quotes cascade maps to "missing".
	 */
	private acquireBatch(n: number): number {
		this.sweepLeakedSlots();
		this.refill();
		const byToken = Math.floor(this.tokens);
		const byConc = MAX_CONCURRENT - this.leases.length;
		const grant = Math.max(0, Math.min(n, byToken, byConc));
		if (grant > 0) {
			this.tokens -= grant;
			const now = Date.now();
			for (let i = 0; i < grant; i++) this.leases.push(now);
		}
		return grant;
	}

	private release(n = 1): void {
		// Drop the n OLDEST leases (FIFO — they correspond to the longest-held
		// slots; identity doesn't matter, only age for the leak sweep).
		this.leases.splice(0, Math.min(n, this.leases.length));
		this.drain();
	}

	/**
	 * Grant queued waiters while capacity + tokens allow. Drain OWNS the
	 * grant accounting so expired waiters (caller abandoned its acquire-race)
	 * are dropped WITHOUT consuming a token or slot — the caller would never
	 * release it, which was the systematic leak feeding the old sweep's
	 * never-fires-under-load problem.
	 */
	private drain(): void {
		while (this.waiters.length > 0) {
			this.refill();
			const w = this.waiters.shift()!;
			if (Date.now() > w.deadline) continue;
			if (this.leases.length < MAX_CONCURRENT && this.tokens >= 1) {
				this.tokens -= 1;
				this.leases.push(Date.now());
				w.wake();
			} else {
				this.waiters.unshift(w);
				break;
			}
		}
	}
}
