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

export class FinnhubStreamDO extends DurableObject<Env> {
	/** Per-symbol active subscriber count (across all client sockets). */
	private subs = new Map<string, number>();

	// --- Dynamic (post-upgrade) subscription delivery -------------------------
	// Tags are immutable after acceptWebSocket, so symbols subscribed at
	// runtime are tracked here for BOTH ref-counting and fan-out. Without this
	// registry the upstream subscription existed but trades never reached the
	// subscribing client (getWebSockets(sym) only sees upgrade-time tags).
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

	/** All sockets that should receive trades for `symbol`: upgrade-time tags
	 *  ∪ dynamic subscribers. */
	private recipientsFor(symbol: string): Set<WebSocket> {
		const out = new Set<WebSocket>(this.ctx.getWebSockets(symbol));
		for (const ws of this.dynSubs.get(symbol) ?? []) out.add(ws);
		return out;
	}
	private upstream: WebSocket | null = null;
	private upstreamReady = false;
	private reconnectAttempts = 0;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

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
		// Tags only — dynamic (post-upgrade) subs are NOT reconstructable after
		// eviction (expandos die with the isolate). Refcounts rebuild
		// conservatively and clients re-assert their dynamic symbols on socket
		// open + a 60s heartbeat (dynAdd is idempotent), which restores both
		// the refcount and delivery.
		for (const ws of all) {
			for (const symbol of this.ctx.getTags(ws) ?? []) {
				this.subs.set(symbol, (this.subs.get(symbol) ?? 0) + 1);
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
		// Tag the server socket with EVERY symbol so broadcast lookups by tag
		// reach this client and the ref-counts rebuild correctly after eviction.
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
			// Idempotent per socket: re-asserts (client reconnect/eviction
			// recovery) don't double-count or double-deliver.
			if (this.dynAdd(ws, symbol)) await this.subscribe(symbol);
		} else if (msg.action === 'unsubscribe') {
			if (this.dynRemove(ws, symbol)) await this.maybeUnsubscribe(symbol);
		}
	}

	async webSocketClose(ws: WebSocket): Promise<void> {
		this.cleanupSocket(ws);
	}

	async webSocketError(ws: WebSocket): Promise<void> {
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
		const tags = new Set<string>([...(this.ctx.getTags(ws) ?? [])]);
		for (const symbol of tags) void this.maybeUnsubscribe(symbol);
		for (const symbol of [...(this.dynBySocket.get(ws) ?? [])]) {
			this.dynRemove(ws, symbol);
			void this.maybeUnsubscribe(symbol);
		}
	}

	// --- Alarm: upstream connect watchdog ---------------------------------

	async alarm(): Promise<void> {
		// Fires ~10s after an upstream socket is created. If it never reached
		// 'open' (half-open TCP under a network partition), force-close + null
		// it so ensureUpstream() retries on the next entry point. No-op once
		// the socket is healthy (upstreamReady=true).
		if (this.upstream && !this.upstreamReady) {
			try {
				this.upstream.close();
			} catch {
				// already gone
			}
			this.upstream = null;
			this.upstreamReady = false;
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
	}

	// --- Upstream Finnhub WebSocket -----------------------------------------

	private ensureUpstream(): void {
		if (this.upstream) return;
		const token = this.env.FINNHUB_API_KEY;
		if (!token) return;

		const ws: WebSocket = new WebSocket(UPSTREAM_URL(token));
		this.upstream = ws;
		this.upstreamReady = false;
		// Connect watchdog: if 'open' doesn't fire within 10s (half-open TCP
		// under a network partition), the alarm tears this socket down so the
		// next entry point's ensureUpstream() can retry. Once 'open' fires,
		// upstreamReady=true and the alarm becomes a no-op.
		this.ctx.storage.setAlarm(Date.now() + 10_000).catch(() => {});

		ws.addEventListener('open', () => {
			this.upstreamReady = true;
			this.reconnectAttempts = 0;
			// Resubscribe everything after a (re)connect.
			for (const symbol of this.subs.keys()) {
				this.sendUpstream({ type: 'subscribe', symbol });
			}
			this.broadcastStatus('open');
		});

		ws.addEventListener('message', (event: MessageEvent) => {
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
