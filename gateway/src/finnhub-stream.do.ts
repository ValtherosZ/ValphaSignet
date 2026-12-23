/**
 * Real-time trade fan-out — a single-shard Durable Object bridging Finnhub's
 * WebSocket to browser clients.
 *
 * Finnhub's `FINNHUB_API_KEY` must never reach the browser, and the free-tier
 * WS should be shared (not opened per-client). This DO holds **one** upstream
 * `wss://ws.finnhub.io` connection, ref-counts per-symbol subscribers, and
 * broadcasts normalized trade messages to interested clients.
 *
 * Uses the **Hibernatable WebSocket** API (`ctx.acceptWebSocket`) so idle
 * connections don't keep the DO billed. The upstream socket is in-memory; if
 * the DO is evicted it is re-established lazily on the next `fetch`.
 *
 * Wire format (server → client):
 *   { type: 'trade', symbol, price, time, volume }
 *   { type: 'status', status: 'open'|'connecting'|'closed' }
 *
 * Client → server (optional, for dynamic re-subscribe):
 *   { action: 'subscribe'|'unsubscribe', symbol }
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

interface FinnhubTrade {
	p: number; // price
	s: string; // symbol
	t: number; // timestamp (ms)
	v: number; // volume
}
interface FinnhubTradeMessage {
	type: 'trade';
	data: FinnhubTrade[];
}

const UPSTREAM_URL = (token: string) => `wss://ws.finnhub.io?token=${token}`;
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 15_000;
/** Upstream silence (any message, pings included) after which the alarm
 *  forces a reconnect — a silently-dead socket never fires onclose. */
const UPSTREAM_STALE_MS = 180_000;

export class FinnhubStreamDO extends DurableObject<Env> {
	/** Per-symbol active subscriber count (across all client sockets). */
	private subs = new Map<string, number>();

	// --- Dynamic (post-upgrade) subscription delivery -------------------------
	// Symbols subscribed at runtime carry no tag, so they are indexed here for
	// fan-out (getWebSockets(sym) only sees upgrade-time tags). It is an index
	// only: whether a socket wants a symbol is decided by its attachment
	// (below), which is what the ref-count follows.
	private dynSubs = new Map<string, Set<WebSocket>>();
	private dynBySocket = new Map<WebSocket, Set<string>>();

	/** Idempotent per-socket dynamic add (safe to re-assert on reconnect). */
	private dynAdd(ws: WebSocket, symbol: string): boolean {
		let bySock = this.dynBySocket.get(ws);
		if (!bySock) {
			bySock = new Set();
			this.dynBySocket.set(ws, bySock);
		}
		if (bySock.has(symbol)) return false; // already delivered to this socket
		bySock.add(symbol);
		let set = this.dynSubs.get(symbol);
		if (!set) {
			set = new Set();
			this.dynSubs.set(symbol, set);
		}
		set.add(ws);
		return true;
	}

	private dynRemove(ws: WebSocket, symbol: string): boolean {
		const bySock = this.dynBySocket.get(ws);
		if (!bySock?.has(symbol)) return false;
		bySock.delete(symbol);
		if (bySock.size === 0) this.dynBySocket.delete(ws);
		this.dynSubs.get(symbol)?.delete(ws);
		if (this.dynSubs.get(symbol)?.size === 0) this.dynSubs.delete(symbol);
		return true;
	}

	// --- Per-socket subscription state ----------------------------------------
	// Every socket carries the exact set of symbols it wants as a hibernation
	// ATTACHMENT, which survives DO eviction (the in-memory registries above
	// do not, and tags cannot be removed one at a time).
	//
	// Why it exists: a symbol from the handshake is tagged for the life of the
	// socket, so `unsubscribe` only removed it from the dynamic registry. The
	// socket kept receiving those trades, the upstream kept the subscription,
	// and after eviction the tag rebuilt the refcount for it. The client's
	// 60s re-assert also counted every handshake symbol a second time.
	// With the attachment, a subscription is counted once when it enters the
	// set and released once when it leaves (or the socket closes).

	/** The symbols `ws` wants, or null for a socket accepted before this existed. */
	private symbolsOf(ws: WebSocket): Set<string> | null {
		try {
			const raw = ws.deserializeAttachment();
			return Array.isArray(raw) ? new Set(raw.filter((x): x is string => typeof x === 'string')) : null;
		} catch {
			return null;
		}
	}

	private setSymbolsOf(ws: WebSocket, symbols: Set<string>): void {
		try {
			ws.serializeAttachment([...symbols]);
		} catch {
			// Not serialisable: delivery still works through the registries;
			// only unsubscribing a handshake symbol degrades to the old way.
		}
	}

	/** What a socket without an attachment is known to want: its tag plus its dynamic entries. */
	private legacySymbolsOf(ws: WebSocket): Set<string> {
		return new Set([...(this.ctx.getTags(ws) ?? []), ...(this.dynBySocket.get(ws) ?? [])]);
	}

	/** The socket's current set, adopted into an attachment if it had none. */
	private currentSymbolsOf(ws: WebSocket): Set<string> {
		const set = this.symbolsOf(ws) ?? this.legacySymbolsOf(ws);
		this.setSymbolsOf(ws, set);
		return set;
	}

	/** True while `ws` still wants `symbol`. */
	private wants(ws: WebSocket, symbol: string): boolean {
		const set = this.symbolsOf(ws);
		return set ? set.has(symbol) : true;
	}

	/** All sockets that should receive trades for `symbol`: sockets tagged or
	 *  registered for it that have not unsubscribed from it. */
	private recipientsFor(symbol: string): Set<WebSocket> {
		const out = new Set<WebSocket>();
		for (const ws of this.ctx.getWebSockets(symbol)) {
			if (this.wants(ws, symbol)) out.add(ws);
		}
		for (const ws of this.dynSubs.get(symbol) ?? []) {
			if (this.wants(ws, symbol)) out.add(ws);
		}
		return out;
	}
	private upstream: WebSocket | null = null;
	private upstreamReady = false;
	private reconnectAttempts = 0;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	/**
	 * Epoch ms when the next reconnect should fire — the ALARM backstop.
	 * `setTimeout` dies with DO eviction, which left a dead upstream
	 * unreconnected until a client happened to message (up to the 60s
	 * heartbeat). The alarm survives eviction and wakes the DO to retry.
	 */
	private reconnectAt: number | null = null;
	/** Last message of ANY type seen from upstream (Finnhub pings count) —
	 *  drives the staleness watchdog. 0 = never connected. */
	private lastUpstreamMessageAt = 0;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
	}

	/**
	 * Rebuild the in-memory `subs` Map from hibernated WS tags.
	 *
	 * After eviction, `this.subs` is empty even though the platform still
	 * holds hibernated client sockets with their original tags. This must
	 * be called on every entry point (fetch, webSocketMessage) so that:
	 *   - `ensureUpstream()`'s 'open' handler resubscribes the right symbols
	 *   - `broadcastStatus()` reaches all interested clients
	 *   - ref-counts are accurate for `maybeUnsubscribe()`
	 */
	private rebuildSubs(): void {
		if (this.subs.size > 0) return;
		const all = this.ctx.getWebSockets();
		if (all.length === 0) return;
		// Each socket's attachment is the exact set it wants — symbols it
		// subscribed to at runtime included, symbols it unsubscribed from
		// excluded. (From tags alone, runtime subs were unreconstructable and
		// their delivery was dead until the client's next re-assert, while
		// unsubscribed handshake symbols came back.) Sockets accepted before
		// attachments existed fall back to their tag. The dynamic registry is
		// re-indexed from the same set so delivery resumes at once.
		for (const ws of all) {
			const wanted = this.symbolsOf(ws) ?? new Set(this.ctx.getTags(ws) ?? []);
			for (const symbol of wanted) {
				this.subs.set(symbol, (this.subs.get(symbol) ?? 0) + 1);
				this.dynAdd(ws, symbol);
			}
		}
		if (this.subs.size > 0) {
			console.log(`[finnhub-stream] rebuilt subs from ${all.length} hibernated sockets:`, [...this.subs.keys()]);
		}
	}

	// --- HTTP upgrade entry (forwarded from the Worker route) ---------------

	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		const raw = url.searchParams.get('symbols') ?? url.searchParams.get('symbol') ?? '';
		const symbols = [...new Set(raw.split(',').map((s) => s.trim().toUpperCase()).filter((s) => s.length > 0))];
		if (req.headers.get('Upgrade') !== 'websocket' || symbols.length === 0) {
			return new Response('Expected a WebSocket upgrade with ?symbols=', { status: 400 });
		}

		this.rebuildSubs();
		this.ensureUpstream();
		for (const symbol of symbols) await this.subscribe(symbol);

		const pair = new WebSocketPair();
		const client = pair[0];
		const server = pair[1];
		// The exact set this socket wants, kept as an attachment so unsubscribe
		// can remove a symbol for good; then tagged with every symbol so
		// lookups by tag reach this client.
		this.setSymbolsOf(server, new Set(symbols));
		this.ctx.acceptWebSocket(server, symbols);

		server.send(
			JSON.stringify({ type: 'status', status: this.upstreamReady ? 'open' : 'connecting' })
		);
		return new Response(null, { status: 101, webSocket: client });
	}

	// --- Hibernatable WS event handlers --------------------------------------

	async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string): Promise<void> {
		this.rebuildSubs();
		this.ensureUpstream();
		let msg: { action?: string; symbol?: string } = {};
		try {
			msg = JSON.parse(typeof message === 'string' ? message : new TextDecoder().decode(message));
		} catch {
			return;
		}
		const symbol = msg.symbol?.toUpperCase();
		if (!symbol) return;

		if (msg.action === 'subscribe') {
			// Idempotent per socket. The client re-asserts its whole set every
			// 60s (eviction recovery), and a handshake symbol is already in
			// the set: counted once, never per re-assert.
			const wanted = this.currentSymbolsOf(ws);
			if (wanted.has(symbol)) return;
			wanted.add(symbol);
			this.setSymbolsOf(ws, wanted);
			this.dynAdd(ws, symbol);
			await this.subscribe(symbol);
		} else if (msg.action === 'unsubscribe') {
			// Removed for good, handshake tag or runtime subscription alike.
			const wanted = this.currentSymbolsOf(ws);
			if (!wanted.has(symbol)) return;
			wanted.delete(symbol);
			this.setSymbolsOf(ws, wanted);
			this.dynRemove(ws, symbol);
			await this.maybeUnsubscribe(symbol);
		}
	}

	async webSocketClose(ws: WebSocket): Promise<void> {
		this.cleanupSocket(ws);
	}

	async webSocketError(ws: WebSocket): Promise<void> {
		// Was silent — a client-side error storm left zero server-side trace.
		console.warn('[finnhub-stream] client socket error — cleaning up');
		this.cleanupSocket(ws);
	}

	/** Decrement every symbol this socket cared about. Idempotent — a browser
	 * may deliver both `close` and `error` for the same socket; without this
	 * guard the second call would double-decrement refcounts and could drive
	 * them negative, silently dropping other clients' subscriptions. */
	private cleanupSocket(ws: WebSocket): void {
		const w = ws as unknown as { _cleaned?: boolean };
		if (w._cleaned) return;
		w._cleaned = true;
		// Release exactly what this socket still wanted: every subscription it
		// added was counted once, and this is the one place they all end.
		const wanted = this.symbolsOf(ws) ?? this.legacySymbolsOf(ws);
		for (const symbol of wanted) void this.maybeUnsubscribe(symbol);
		for (const symbol of [...(this.dynBySocket.get(ws) ?? [])]) this.dynRemove(ws, symbol);
	}

	// --- Alarm: connect watchdog + reconnect backstop + liveness tick -----

	async alarm(): Promise<void> {
		// 1) Connect watchdog: fires ~10s after an upstream socket is created.
		// If it never reached 'open' (half-open TCP under a network partition),
		// force-close + null it so ensureUpstream() retries.
		if (this.upstream && !this.upstreamReady) {
			try {
				this.upstream.close();
			} catch {
				// already gone
			}
			this.upstream = null;
			this.upstreamReady = false;
		}

		// 2) Reconnect backstop: woken post-eviction where the setTimeout died.
		if (!this.upstream && this.subs.size > 0) {
			if (this.reconnectAt !== null && Date.now() >= this.reconnectAt) {
				this.reconnectAt = null;
				this.ensureUpstream();
			}
		} else if (this.upstream && this.upstreamReady && this.subs.size > 0) {
			// 3) Liveness watchdog: a silently-dead upstream (no close frame —
			// NAT timeout, provider hiccup) never triggers onclose, so trades
			// stopped forever while every client showed a healthy 'open'.
			// Finnhub emits ping frames continuously, so ~3 min of total
			// silence means the socket is dead: force a reconnect. (Cost of a
			// false positive is one cheap reconnect; cost of the gap was an
			// indefinitely frozen stream.)
			const silentFor = Date.now() - this.lastUpstreamMessageAt;
			if (this.lastUpstreamMessageAt > 0 && silentFor > UPSTREAM_STALE_MS) {
				console.warn(`[finnhub-stream] upstream silent ${Math.round(silentFor / 1000)}s — forcing reconnect`);
				try {
					this.upstream.close();
				} catch {
					// already gone
				}
				this.upstream = null;
				this.upstreamReady = false;
				this.reconnectAt = Date.now() + 1_000;
			}
		}

		// 4) Self-reschedule the liveness tick ONLY while subscribers exist —
		// with none, let the DO hibernate fully (no alarms, no billing).
		if (this.subs.size > 0) {
			this.ctx.storage.setAlarm(Date.now() + 60_000).catch(() => {});
		}
	}

	// --- Subscription bookkeeping -------------------------------------------

	private async subscribe(symbol: string): Promise<void> {
		const count = (this.subs.get(symbol) ?? 0) + 1;
		this.subs.set(symbol, count);
		if (count === 1) {
			await this.ensureUpstream();
			this.sendUpstream({ type: 'subscribe', symbol });
		}
	}

	private async maybeUnsubscribe(symbol: string): Promise<void> {
		const count = (this.subs.get(symbol) ?? 0) - 1;
		if (count <= 0) {
			this.subs.delete(symbol);
			this.sendUpstream({ type: 'unsubscribe', symbol });
		} else {
			this.subs.set(symbol, count);
		}
		// Idle teardown: no subscribers → drop the upstream + timers + alarm so
		// a departed last client doesn't keep this singleton connected (and
		// billed) forever. ensureUpstream() re-establishes lazily on demand.
		if (this.subs.size === 0) this.teardownUpstream();
	}

	private teardownUpstream(): void {
		this.reconnectAt = null;
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		if (this.upstream) {
			try {
				this.upstream.close();
			} catch {
				// already gone
			}
			this.upstream = null;
			this.upstreamReady = false;
		}
		this.ctx.storage.deleteAlarm().catch(() => {});
	}

	// --- Upstream Finnhub WebSocket -----------------------------------------

	private ensureUpstream(): void {
		if (this.upstream) return;
		const token = this.env.FINNHUB_API_KEY;
		if (!token) return;

		const ws: WebSocket = new WebSocket(UPSTREAM_URL(token));
		this.upstream = ws;
		this.upstreamReady = false;
		this.lastUpstreamMessageAt = Date.now();
		// Connect watchdog: if 'open' doesn't fire within 10s (half-open TCP
		// under a network partition), the alarm tears this socket down so the
		// next entry point's ensureUpstream() can retry. Once 'open' fires,
		// upstreamReady=true and the alarm becomes a no-op. The same alarm
		// doubles as the recurring liveness tick (see alarm()).
		this.ctx.storage.setAlarm(Date.now() + 10_000).catch(() => {});

		ws.addEventListener('open', () => {
			this.upstreamReady = true;
			this.reconnectAttempts = 0;
			this.lastUpstreamMessageAt = Date.now();
			// Resubscribe everything after a (re)connect.
			for (const symbol of this.subs.keys()) {
				this.sendUpstream({ type: 'subscribe', symbol });
			}
			this.broadcastStatus('open');
		});

		ws.addEventListener('message', (event: MessageEvent) => {
			// ANY message (pings included) proves the socket alive.
			this.lastUpstreamMessageAt = Date.now();
			let msg: FinnhubTradeMessage | { type: string };
			try {
				msg = JSON.parse(typeof event.data === 'string' ? event.data : '');
			} catch {
				return;
			}
			if (msg.type !== 'trade') return;
			const trades = (msg as FinnhubTradeMessage).data ?? [];
			// Group by symbol, broadcast each trade to that symbol's subscribers.
			for (const t of trades) {
				const sym = t.s?.toUpperCase();
				if (!sym) continue;
				const payload = JSON.stringify({
					type: 'trade',
					symbol: sym,
					price: t.p,
					time: t.t,
					volume: t.v
				});
				for (const client of this.recipientsFor(sym)) {
					try {
						client.send(payload);
					} catch {
						// socket may be closing; ignore
					}
				}
			}
		});

		const scheduleReconnect = (): void => {
			this.upstream = null;
			this.upstreamReady = false;
			this.broadcastStatus('connecting');
			if (this.reconnectTimer) return;
			const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** this.reconnectAttempts);
			this.reconnectAttempts += 1;
			// Alarm backstop (survives eviction — setTimeout does not): if the
			// DO is evicted before the timer fires, the alarm wakes it and
			// alarm() retries the reconnect.
			this.reconnectAt = Date.now() + delay;
			this.ctx.storage.setAlarm(this.reconnectAt).catch(() => {});
			this.reconnectTimer = setTimeout(() => {
				this.reconnectTimer = null;
				// Only reconnect if something still cares.
				if (this.subs.size > 0) this.ensureUpstream();
			}, delay);
		};

		ws.addEventListener('close', scheduleReconnect);
		ws.addEventListener('error', scheduleReconnect);
	}

	private sendUpstream(msg: { type: string; symbol: string }): void {
		if (this.upstream && this.upstreamReady) {
			try {
				this.upstream.send(JSON.stringify(msg));
			} catch {
				// upstream not ready yet; subscriptions are replayed on 'open'
			}
		}
	}

	private broadcastStatus(status: 'open' | 'connecting' | 'closed'): void {
		const payload = JSON.stringify({ type: 'status', status });
		for (const symbol of this.subs.keys()) {
			for (const client of this.recipientsFor(symbol)) {
				try {
					client.send(payload);
				} catch {
					// ignore
				}
			}
		}
	}
}
