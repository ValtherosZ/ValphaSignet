/**
 * Real-time CRYPTO trade fan-out — a single-shard Durable Object bridging
 * Coinbase's public market-data WebSocket to browser clients.
 *
 * Finnhub's free WS stream is stocks-only, so crypto (`*-USD`) prices had to
 * ride the 10s Yahoo poll. Coinbase's public feed needs NO API key for the
 * ticker channel and prices products in TRUE USD (unlike Binance's USDT
 * basis), which matches the app's USD portfolio semantics.
 *
 * Same architecture as `FinnhubStreamDO`: ONE shared upstream
 * (`wss://ws-feed.exchange.coinbase.com`), per-symbol subscriber ref-counts,
 * tag-based fan-out to hibernatable client sockets, exponential reconnect.
 * Trades are normalized to the shared wire format so the client hook needs
 * no per-source parsing:
 *   { type: 'trade', symbol, price, time, volume }
 *   { type: 'status', status: 'open'|'connecting'|'closed' }
 */
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

/** Coinbase ticker message (fields of interest; price/time/size are strings). */
interface CoinbaseTicker {
	type: 'ticker';
	product_id: string;
	price?: string;
	time?: string;
	last_size?: string;
}

const UPSTREAM_URL = 'wss://ws-feed.exchange.coinbase.com';
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 15_000;
/** Upstream silence after which the alarm forces a reconnect (Coinbase
 *  streams heartbeats/subscriptions, so total silence = dead socket). */
const UPSTREAM_STALE_MS = 180_000;

export class CryptoStreamDO extends DurableObject<Env> {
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
	/** Epoch ms of the next reconnect — the ALARM backstop (setTimeout dies
	 *  with eviction; see FinnhubStreamDO for the full rationale). */
	private reconnectAt: number | null = null;
	/** Last message of ANY type seen from upstream (drives staleness alarm). */
	private lastUpstreamMessageAt = 0;

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
	}

	/**
	 * Rebuild the in-memory `subs` Map from hibernated WS tags (same eviction
	 * recovery contract as FinnhubStreamDO — see that file for the rationale).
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
			console.log(`[crypto-stream] rebuilt subs from ${all.length} hibernated sockets:`, [...this.subs.keys()]);
		}
	}

	// --- HTTP upgrade entry (forwarded from the Worker route) ---------------

	async fetch(req: Request): Promise<Response> {
		const url = new URL(req.url);
		const raw = url.searchParams.get('symbols') ?? '';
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
		// Was silent — a client-side error storm left zero server-side trace.
		console.warn('[crypto-stream] client socket error — cleaning up');
		this.cleanupSocket(ws);
	}

	/** Idempotent double-decrement guard (see FinnhubStreamDO.cleanupSocket). */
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

	// --- Alarm: connect watchdog + reconnect backstop + liveness tick -----
	// (Mirrors FinnhubStreamDO.alarm — see that file for the rationale.)

	async alarm(): Promise<void> {
		// 1) Connect watchdog.
		if (this.upstream && !this.upstreamReady) {
			try {
				this.upstream.close();
			} catch {
				// already gone
			}
			this.upstream = null;
			this.upstreamReady = false;
		}

		// 2) Reconnect backstop (post-eviction wake).
		if (!this.upstream && this.subs.size > 0) {
			if (this.reconnectAt !== null && Date.now() >= this.reconnectAt) {
				this.reconnectAt = null;
				this.ensureUpstream();
			}
		} else if (this.upstream && this.upstreamReady && this.subs.size > 0) {
			// 3) Liveness watchdog: silently-dead upstream (no close frame).
			const silentFor = Date.now() - this.lastUpstreamMessageAt;
			if (this.lastUpstreamMessageAt > 0 && silentFor > UPSTREAM_STALE_MS) {
				console.warn(`[crypto-stream] upstream silent ${Math.round(silentFor / 1000)}s — forcing reconnect`);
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

		// 4) Self-reschedule only while subscribers exist (full hibernate otherwise).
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
			this.sendUpstream({ type: 'subscribe', product_ids: [symbol], channels: ['ticker'] });
		}
	}

	private async maybeUnsubscribe(symbol: string): Promise<void> {
		const count = (this.subs.get(symbol) ?? 0) - 1;
		if (count <= 0) {
			this.subs.delete(symbol);
			this.sendUpstream({ type: 'unsubscribe', product_ids: [symbol], channels: ['ticker'] });
		} else {
			this.subs.set(symbol, count);
		}
		// Idle teardown: no subscribers → drop upstream + timers + alarm so a
		// departed last client doesn't keep this singleton connected/billed.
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

	// --- Upstream Coinbase WebSocket -----------------------------------------

	private ensureUpstream(): void {
		if (this.upstream) return;

		const ws: WebSocket = new WebSocket(UPSTREAM_URL);
		this.upstream = ws;
		this.upstreamReady = false;
		this.lastUpstreamMessageAt = Date.now();
		// Connect watchdog: force-close a half-open upstream after 10s so the
		// next entry point retries (see FinnhubStreamDO.alarm).
		this.ctx.storage.setAlarm(Date.now() + 10_000).catch(() => {});

		ws.addEventListener('open', () => {
			this.upstreamReady = true;
			this.reconnectAttempts = 0;
			this.lastUpstreamMessageAt = Date.now();
			// Resubscribe everything after a (re)connect.
			for (const symbol of this.subs.keys()) {
				this.sendUpstream({ type: 'subscribe', product_ids: [symbol], channels: ['ticker'] });
			}
			this.broadcastStatus('open');
		});

		ws.addEventListener('message', (event: MessageEvent) => {
			// ANY message (heartbeats included) proves the socket alive.
			this.lastUpstreamMessageAt = Date.now();
			let msg: (CoinbaseTicker | { type: string }) & { message?: string; reason?: string };
			try {
				msg = JSON.parse(typeof event.data === 'string' ? event.data : '');
			} catch {
				return;
			}
			if (msg.type !== 'ticker') {
				if (msg.type === 'error') {
					console.error('[crypto-stream] upstream error:', (msg as { message?: string }).message);
				}
				return;
			}
			const t = msg as CoinbaseTicker;
			const sym = t.product_id?.toUpperCase();
			const price = Number(t.price);
			if (!sym || !Number.isFinite(price) || price <= 0) return;
			const payload = JSON.stringify({
				type: 'trade',
				symbol: sym,
				price,
				time: t.time ? Date.parse(t.time) : Date.now(),
				volume: Number(t.last_size) || 0
			});
			for (const client of this.recipientsFor(sym)) {
				try {
					client.send(payload);
				} catch {
					// socket may be closing; ignore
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
			// Alarm backstop (survives eviction — setTimeout does not).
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

	private sendUpstream(msg: Record<string, unknown>): void {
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
