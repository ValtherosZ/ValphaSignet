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

export class CryptoStreamDO extends DurableObject<Env> {
	/** Per-symbol active subscriber count (across all client sockets). */
	private subs = new Map<string, number>();
	private upstream: WebSocket | null = null;
	private upstreamReady = false;
	private reconnectAttempts = 0;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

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
		for (const ws of all) {
			const tags = this.ctx.getTags(ws) ?? [];
			const extra = (ws as unknown as { _subs?: Set<string> })._subs;
			const symbols = new Set<string>(tags);
			if (extra) for (const s of extra) symbols.add(s);
			for (const symbol of symbols) {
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
			const tags = new Set(this.ctx.getTags(ws) ?? []);
			if (!tags.has(symbol)) {
				(ws as unknown as { _subs?: Set<string> })._subs ??= new Set(tags);
				(ws as unknown as { _subs?: Set<string> })._subs!.add(symbol);
			}
			await this.subscribe(symbol);
		} else if (msg.action === 'unsubscribe') {
			(ws as unknown as { _subs?: Set<string> })._subs?.delete(symbol);
			await this.maybeUnsubscribe(symbol);
		}
	}

	async webSocketClose(ws: WebSocket): Promise<void> {
		this.cleanupSocket(ws);
	}

	async webSocketError(ws: WebSocket): Promise<void> {
		this.cleanupSocket(ws);
	}

	/** Idempotent double-decrement guard (see FinnhubStreamDO.cleanupSocket). */
	private cleanupSocket(ws: WebSocket): void {
		const w = ws as unknown as { _cleaned?: boolean };
		if (w._cleaned) return;
		w._cleaned = true;
		const tags = new Set<string>([...(this.ctx.getTags(ws) ?? [])]);
		const extra = (ws as unknown as { _subs?: Set<string> })._subs;
		if (extra) for (const s of extra) tags.add(s);
		for (const symbol of tags) void this.maybeUnsubscribe(symbol);
	}

	// --- Alarm: upstream connect watchdog ---------------------------------

	async alarm(): Promise<void> {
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
	}

	// --- Upstream Coinbase WebSocket -----------------------------------------

	private ensureUpstream(): void {
		if (this.upstream) return;

		const ws: WebSocket = new WebSocket(UPSTREAM_URL);
		this.upstream = ws;
		this.upstreamReady = false;
		// Connect watchdog: force-close a half-open upstream after 10s so the
		// next entry point retries (see FinnhubStreamDO.alarm).
		this.ctx.storage.setAlarm(Date.now() + 10_000).catch(() => {});

		ws.addEventListener('open', () => {
			this.upstreamReady = true;
			this.reconnectAttempts = 0;
			// Resubscribe everything after a (re)connect.
			for (const symbol of this.subs.keys()) {
				this.sendUpstream({ type: 'subscribe', product_ids: [symbol], channels: ['ticker'] });
			}
			this.broadcastStatus('open');
		});

		ws.addEventListener('message', (event: MessageEvent) => {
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
			for (const client of this.ctx.getWebSockets(sym)) {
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
			for (const client of this.ctx.getWebSockets(symbol)) {
				try {
					client.send(payload);
				} catch {
					// ignore
				}
			}
		}
	}
}
