/**
 * Live trade-socket hub — ONE shared WebSocket per route class (`/ws/quotes`,
 * `/ws/crypto`) with ref-counted per-symbol subscriptions.
 *
 * WHY THIS EXISTS (the spam-freeze fix): `useLiveTrades` used to open a NEW
 * WebSocket on every symbol change — one handshake per stock-page navigation.
 * The gateway rate-limits WS handshakes per IP (`ws:` bucket, 200/60s), so a
 * user switching symbols 3–5×/s exhausted the bucket within a minute; the
 * handshakes then failed BEFORE auth (the browser WS API hides the HTTP 403,
 * so the client couldn't tell "rate-limited" from "broken") and an unbounded
 * 1s→15s reconnect loop kept the "Live" badge dead for up to a minute — for
 * every tab and the Android shell on the same IP.
 *
 * With the hub, navigation between symbols pushes `{action:'subscribe'}` /
 * `{action:'unsubscribe'}` deltas over the SAME socket (the stream DOs
 * ref-count server-side) — zero extra handshakes after the first. Reconnect
 * state is MODULE-level (a symbol switch can no longer reset the backoff to
 * the 1s fast path), delays carry jitter (de-syncs multiple tabs), and a
 * gateway rate-limit close (code 4001, see `ws-quotes.ts`) parks the socket
 * for the full 60s window instead of hammering.
 */
import type { LiveStatus } from './live-status';
import { isCryptoSymbol } from '$lib/config/crypto';

export interface TradeTick {
	price: number;
	time: number;
	volume: number;
}

export interface TradeSubscriber {
	onTrade: (t: TradeTick) => void;
	onStatus: (s: LiveStatus) => void;
}

export type TradeRoute = 'stocks' | 'crypto';

export function tradeRouteFor(symbol: string): TradeRoute {
	return isCryptoSymbol(symbol) ? 'crypto' : 'stocks';
}

const RECONNECT_MAX_MS = 15_000;
/** Gateway rate-limit close code (ws-quotes.ts / ws-crypto.ts) → wait out
 *  the bucket window instead of hammering handshakes. */
const RATE_LIMIT_CLOSE_CODE = 4001;
const RATE_LIMIT_BACKOFF_MS = 60_000;

type TokenProvider = () => Promise<string | null>;

interface RouteState {
	socket: WebSocket | null;
	ready: boolean;
	connecting: boolean;
	/** Module-level across symbol switches — navigation can't reset the ladder. */
	attempts: number;
	reconnectTimer: ReturnType<typeof setTimeout> | null;
	rateLimitedUntil: number;
	subs: Map<string, Set<TradeSubscriber>>;
}

function makeRouteState(): RouteState {
	return {
		socket: null,
		ready: false,
		connecting: false,
		attempts: 0,
		reconnectTimer: null,
		rateLimitedUntil: 0,
		subs: new Map()
	};
}

const routes: Record<TradeRoute, RouteState> = { stocks: makeRouteState(), crypto: makeRouteState() };
let tokenProvider: TokenProvider | null = null;

/** Idempotent — every hook passes its auth token getter; the hub uses the
 *  most recent one (they're all the same Clerk session). */
export function setTradeTokenProvider(fn: TokenProvider): void {
	tokenProvider = fn;
}

function broadcastStatus(st: RouteState, s: LiveStatus): void {
	for (const set of st.subs.values()) for (const sub of set) sub.onStatus(s);
}

function teardown(st: RouteState): void {
	if (st.reconnectTimer) {
		clearTimeout(st.reconnectTimer);
		st.reconnectTimer = null;
	}
	if (st.socket) {
		st.socket.onclose = null;
		try {
			st.socket.close();
		} catch {
			/* ignore */
		}
		st.socket = null;
	}
	st.ready = false;
	st.connecting = false;
	// Fresh re-entry: a user returning after an idle teardown shouldn't
	// inherit the escalated backoff ladder from a previous session's
	// failures. (rateLimitedUntil deliberately persists — the IP bucket
	// is still exhausted regardless of our socket state.)
	st.attempts = 0;
}

function scheduleReconnect(route: TradeRoute, delayOverride?: number): void {
	const st = routes[route];
	if (st.reconnectTimer) clearTimeout(st.reconnectTimer);
	let delay = delayOverride;
	if (delay === undefined) {
		const base = Math.min(RECONNECT_MAX_MS, 1000 * 2 ** Math.min(st.attempts, 4));
		// ±25% jitter de-syncs multiple tabs retrying after the same blip —
		// synchronized retries are what turned a hiccup into a storm.
		delay = Math.round(base * (0.75 + Math.random() * 0.5));
		// Escalate here, where the delay is computed. The counter used to be
		// bumped after `delay` was always defined, so the ladder never
		// advanced and a dead gateway was retried about once a second.
		// Override-driven parks (rate-limit windows) are not socket failures
		// and must not escalate.
		st.attempts += 1;
	}
	st.reconnectTimer = setTimeout(() => {
		st.reconnectTimer = null;
		void connect(route);
	}, delay);
}

async function connect(route: TradeRoute): Promise<void> {
	const st = routes[route];
	if (st.connecting || st.socket) return;
	if (st.subs.size === 0) return; // nobody listening — stay torn down

	const now = Date.now();
	if (now < st.rateLimitedUntil) {
		scheduleReconnect(route, st.rateLimitedUntil - now + 250);
		return;
	}

	const workerUrl = import.meta.env.VITE_WORKER_URL as string | undefined;
	if (!workerUrl || !tokenProvider) return;

	st.connecting = true;
	let token: string | null = null;
	try {
		token = await tokenProvider();
	} catch {
		token = null;
	}
	st.connecting = false;
	if (st.socket) return; // raced with another connect
	if (st.subs.size === 0) return;
	if (!token) {
		broadcastStatus(st, 'closed');
		scheduleReconnect(route);
		return;
	}

	const path = route === 'crypto' ? '/ws/crypto' : '/ws/quotes';
	// The gateway requires ≥1 symbol at handshake — seed with any current
	// subscription; further symbols ride subscribe-deltas after open.
	const first = [...st.subs.keys()][0];
	const seeded = first; // counted server-side via the handshake tag — onopen must NOT re-assert it
	const url = `${workerUrl}${path}?symbols=${encodeURIComponent(first)}&token=${encodeURIComponent(token)}`;

	const ws = new WebSocket(url);
	st.socket = ws;
	broadcastStatus(st, 'connecting');

	ws.onopen = () => {
		st.ready = true;
		st.attempts = 0;
		// (Re)subscribe everything EXCEPT the handshake-seeded symbol — the
		// DO already counts it (seed tag), and re-asserting it would
		// double-ref-count upstream (an unsubscribe delta only decrements
		// back to 1, leaking one symbol of quota for the socket's life).
		// After a reconnect the DO ref-counts were rebuilt server-side;
		// subscribe is idempotent.
		for (const sym of st.subs.keys()) {
			if (sym === seeded) continue;
			try {
				ws.send(JSON.stringify({ action: 'subscribe', symbol: sym }));
			} catch {
				/* onclose path handles recovery */
			}
		}
		broadcastStatus(st, 'open');
	};

	ws.onmessage = (ev) => {
		let msg: { type?: string; status?: LiveStatus; symbol?: string; price?: number; time?: number; volume?: number };
		try {
			msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
		} catch {
			return;
		}
		if (msg.type === 'status' && msg.status) {
			st.ready = msg.status === 'open';
			broadcastStatus(st, msg.status);
			return;
		}
		if (msg.type === 'trade' && typeof msg.price === 'number' && msg.symbol) {
			const set = st.subs.get(msg.symbol.toUpperCase());
			if (set) {
				const tick = {
					price: msg.price,
					time: msg.time ?? Date.now(),
					volume: typeof msg.volume === 'number' ? msg.volume : 0
				};
				for (const sub of set) sub.onTrade(tick);
			}
		}
	};

	ws.onclose = (ev) => {
		if (st.socket !== ws) return; // stale socket event
		st.socket = null;
		st.ready = false;
		broadcastStatus(st, 'closed');
		if (st.subs.size === 0) return; // idle — stay down
		if (ev.code === RATE_LIMIT_CLOSE_CODE) {
			// The gateway told us the IP bucket is exhausted: park for the
			// window instead of feeding the storm (attempts untouched — this
			// isn't a socket failure).
			st.rateLimitedUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
			scheduleReconnect(route, RATE_LIMIT_BACKOFF_MS);
			return;
		}
		scheduleReconnect(route);
	};

	ws.onerror = () => {
		try {
			ws.close();
		} catch {
			/* ignore */
		}
	};
}

export function subscribeTrades(route: TradeRoute, symbol: string, sub: TradeSubscriber): void {
	const st = routes[route];
	let set = st.subs.get(symbol);
	if (!set) {
		set = new Set();
		st.subs.set(symbol, set);
	}
	set.add(sub);

	// The DOs accept subscribe deltas at ANY socket state — they ref-count
	// immediately and their upstream-open handler replays every counted
	// symbol. Gating on `st.ready` (which the DO's `status:'connecting'`
	// messages ALSO clear during routine upstream reconnects) used to drop
	// the delta with no replay — the symbol then streamed nothing for the
	// socket's remaining lifetime while the Live badge showed healthy.
	if (st.socket && st.socket.readyState === WebSocket.OPEN) {
		try {
			st.socket.send(JSON.stringify({ action: 'subscribe', symbol }));
		} catch {
			/* onclose path handles recovery */
		}
		sub.onStatus(st.ready ? 'open' : 'connecting');
	} else {
		// Socket still handshaking (onopen replays all subs) or absent.
		sub.onStatus(st.connecting || st.socket ? 'connecting' : 'closed');
		void connect(route);
	}
}

export function unsubscribeTrades(route: TradeRoute, symbol: string, sub: TradeSubscriber): void {
	const st = routes[route];
	const set = st.subs.get(symbol);
	if (!set) return;
		set.delete(sub);
	if (set.size === 0) {
		st.subs.delete(symbol);
		// Symmetric with subscribe: send whenever the wire is open (the DO
		// ref-counts at any state), not only when `ready` — otherwise the
		// upstream sub leaks until socket close.
		if (st.socket && st.socket.readyState === WebSocket.OPEN) {
			try {
				st.socket.send(JSON.stringify({ action: 'unsubscribe', symbol }));
			} catch {
				/* ignore */
			}
		}
	}
	// Idle teardown: no subscribers at all → drop the socket entirely so a
	// departed last tab doesn't hold a gateway connection (and its handshake
	// budget) open forever.
	if (st.subs.size === 0) teardown(st);
}
