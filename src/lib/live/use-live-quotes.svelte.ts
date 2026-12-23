/**
 * `useLiveQuotes(getSymbols)` — multi-symbol live trade stream for the dashboard.
 *
 * Sibling of `useLiveTrades` (which streams ONE symbol for a chart). This hook
 * keeps up to TWO persistent WebSockets and a `symbol -> last trade price`
 * map that callers merge into their quotes:
 *   - stocks  → gateway `/ws/quotes`  (Finnhub bridge; live during the US cash
 *     session 09:30–16:00 ET, torn down at the close — see market-hours.ts)
 *   - crypto  → gateway `/ws/crypto`  (Coinbase ticker bridge; 24/7, crypto
 *     never closes)
 *
 * Symbol-set changes do NOT tear the sockets down: while a stream is open,
 * deltas are pushed as {action:subscribe|unsubscribe} messages (both DOs
 * ref-count per symbol). Only an empty set or component destroy closes a
 * socket. Market-hours gating applies ONLY to the stock stream.
 *
 * Prices are KEPT when a stream tears down — they're valid last-known marks
 * and the holdings table already renders stale quotes gracefully (`_stale`).
 *
 * MUST be called during a component's initialization (it calls `useAuth`).
 */
import { useAuth } from '$lib/auth/clerk.svelte';
import { isMarketOpen } from '$lib/market-hours';
import { isCryptoSymbol } from '$lib/config/crypto';
import { liveStatusRef, type LiveStatus } from './live-status';
import { onDestroy } from 'svelte';

const FLUSH_MS = 100;
// Backoff ceiling for reconnects. 30s (was 15s): with the WS-drop backfill
// now guarded by REST staleness (portfolio.svelte.ts), a slower ceiling halves
// the reconnect churn against a flapping gateway without hurting recovery —
// the socket still reconnects instantly after clean drops (attempts reset on
// every successful open).
const RECONNECT_MAX_MS = 30_000;
// Hidden tabs get no fast reconnect — the stream's purpose is live UI updates
// and nothing is watching. Visible tabs keep the exponential fast path.
const HIDDEN_RECONNECT_MIN_MS = 30_000;
const MARKET_RECHECK_MS = 60_000;

export interface LiveQuotes {
	/** Latest trade price per symbol (last-known while a stream is down). */
	prices: Readonly<Record<string, number>>;
	/** Combined socket state: open if ANY stream is open, else connecting, else closed. */
	status: LiveStatus;
	/** Epoch ms of the most recent trade across all symbols, or null. */
	lastTradeAt: number | null;
}

/** Mirrors the gateway caps (ws-quotes.ts / ws-crypto.ts) — over the cap the
 * upgrade is rejected with 400, which would loop the reconnect backoff. */
const MAX_WS_SYMBOLS = 40;

function splitSymbols(symbols: string[]): { stocks: string[]; crypto: string[] } {
	const list = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter((s) => s.length > 0))].sort();
	const stocks: string[] = [];
	const crypto: string[] = [];
	for (const s of list) {
		if (isCryptoSymbol(s)) crypto.push(s);
		else stocks.push(s);
	}
	if (stocks.length > MAX_WS_SYMBOLS) {
		console.warn(
			`[live-quotes] ${stocks.length} stock symbols exceed the WS cap (${MAX_WS_SYMBOLS}) — streaming the first ${MAX_WS_SYMBOLS}; the rest refresh via polling.`
		);
		stocks.length = MAX_WS_SYMBOLS;
	}
	if (crypto.length > MAX_WS_SYMBOLS) {
		console.warn(
			`[live-quotes] ${crypto.length} crypto pairs exceed the WS cap (${MAX_WS_SYMBOLS}) — streaming the first ${MAX_WS_SYMBOLS}; the rest refresh via polling.`
		);
		crypto.length = MAX_WS_SYMBOLS;
	}
	return { stocks, crypto };
}

type SlotName = 'stocks' | 'crypto';

interface SlotState {
	socket: WebSocket | null;
	ready: boolean;
	subscribed: Set<string>;
	gated: boolean;
	route: string;
	closed: boolean;
	reconnectTimer: ReturnType<typeof setTimeout> | null;
	attempts: number;
}

export function useLiveQuotes(getSymbols: () => string[]): LiveQuotes {
	const auth = useAuth();

	let prices = $state<Record<string, number>>({});
	let status = $state<LiveStatus>('idle');
	let lastTradeAt = $state<number | null>(null);

	// Per-stream statuses (non-reactive) → combined reactive status. Every
	// local transition is mirrored into the shared non-reactive box so the
	// quotes query's poll cadence (portfolio.svelte.ts) can react to the
	// stream's health without a reactive dependency on this hook.
	const streamStatus: Record<SlotName, LiveStatus> = { stocks: 'idle', crypto: 'idle' };
	const combine = (): void => {
		const order: LiveStatus[] = ['open', 'connecting', 'closed'];
		for (const s of order) {
			if (streamStatus.stocks === s || streamStatus.crypto === s) {
				status = s;
				liveStatusRef.status = s;
				return;
			}
		}
		status = 'idle';
		liveStatusRef.status = 'idle';
	};
	const setStatus = (slot: SlotName, next: LiveStatus): void => {
		streamStatus[slot] = next;
		combine();
	};

	// Reactive market-hours flag. A 60s interval re-evaluates `isMarketOpen()`;
	// when it flips, the STOCK stream effect below tears down (close) or
	// reconnects (open). Crypto runs 24/7 and ignores this flag.
	let marketOpen = $state(isMarketOpen());
	$effect(() => {
		const timer = setInterval(() => {
			marketOpen = isMarketOpen();
		}, MARKET_RECHECK_MS);
		return () => clearInterval(timer);
	});

	// Shared non-reactive trade buffer; flushed on a throttle so bursts across
	// many symbols coalesce into ~10 renders/sec.
	const buffer = new Map<string, { price: number; time: number }>();
	const flush = (): void => {
		if (buffer.size === 0) return;
		const next: Record<string, number> = { ...prices };
		let latest: number | null = null;
		for (const [sym, t] of buffer) {
			next[sym] = t.price;
			if (latest === null || t.time > latest) latest = t.time;
		}
		buffer.clear();
		prices = next;
		if (latest !== null) lastTradeAt = latest;
	};
	let flushTimer: ReturnType<typeof setInterval> | null = null;

	const workerUrl = import.meta.env.VITE_WORKER_URL as string | undefined;

	const slots: Record<SlotName, SlotState> = {
		stocks: {
			socket: null,
			ready: false,
			subscribed: new Set(),
			gated: true,
			route: '/ws/quotes',
			closed: false,
			reconnectTimer: null,
			attempts: 0
		},
		crypto: {
			socket: null,
			ready: false,
			subscribed: new Set(),
			gated: false,
			route: '/ws/crypto',
			closed: false,
			reconnectTimer: null,
			attempts: 0
		}
	};

	const teardown = (slot: SlotName): void => {
		const st = slots[slot];
		st.closed = true;
		if (st.reconnectTimer) clearTimeout(st.reconnectTimer);
		st.reconnectTimer = null;
		if (st.socket) {
			st.socket.onclose = null;
			try {
				st.socket.close();
			} catch {
				/* ignore */
			}
		}
		st.socket = null;
		st.ready = false;
		st.subscribed.clear();
		setStatus(slot, 'idle');
	};

	const ensureStream = (slot: SlotName, symbols: string[]): void => {
		const st = slots[slot];
		if (symbols.length === 0) {
			teardown(slot);
			return;
		}

		const scheduleReconnect = (): void => {
			if (st.closed) return;
			// Don't fight a closed market — the 60s re-check handles re-open.
			if (st.gated && !isMarketOpen()) {
				setStatus(slot, 'idle');
				return;
			}
			if (st.reconnectTimer) clearTimeout(st.reconnectTimer);
			const exp = Math.min(RECONNECT_MAX_MS, 1000 * 2 ** st.attempts);
			const delay =
				typeof document !== 'undefined' && document.hidden
					? Math.max(exp, HIDDEN_RECONNECT_MIN_MS)
					: exp;
			st.attempts += 1;
			st.reconnectTimer = setTimeout(() => void connect(), delay);
		};

		const connect = async (): Promise<void> => {
			if (st.closed) return;
			try {
				await open(slot, scheduleReconnect);
			} catch {
				// `connect` is fired and forgotten (`void connect()`), so a throw
				// here would be an unhandled rejection and would skip the
				// reconnect: the slot stayed "connecting" with no socket and no
				// timer, and live prices were dead until the symbol set changed.
				scheduleReconnect();
			}
		};

		const open = async (slot: SlotName, scheduleReconnect: () => void): Promise<void> => {
			const st = slots[slot];
			if (st.closed) return;
			const token = await auth.getToken();
			if (st.closed) return;
			if (!token) {
				setStatus(slot, 'closed');
				scheduleReconnect();
				return;
			}

			const url = `${workerUrl}${st.route}?symbols=${encodeURIComponent(
				[...st.subscribed].join(',')
			)}&token=${encodeURIComponent(token)}`;
			const ws = new WebSocket(url);
			st.socket = ws;

			ws.onopen = () => {
				st.attempts = 0;
			};

			ws.onmessage = (ev) => {
				let msg: { type?: string; status?: LiveStatus; symbol?: string; price?: number; time?: number };
				try {
					msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
				} catch {
					return;
				}
				if (msg.type === 'status' && msg.status) {
					st.ready = msg.status === 'open';
					setStatus(slot, msg.status);
					return;
				}
				if (msg.type === 'trade' && typeof msg.price === 'number' && msg.symbol) {
					buffer.set(msg.symbol.toUpperCase(), {
						price: msg.price,
						time: msg.time ?? Date.now()
					});
				}
			};

			ws.onclose = () => {
				if (st.closed) return;
				flush();
				st.ready = false;
				setStatus(slot, 'closed');
				scheduleReconnect();
			};

			ws.onerror = () => {
				try {
					ws.close();
				} catch {
					/* ignore */
				}
			};
		};

		// Re-opened slot after a teardown: re-arm lifecycle flags.
		if (st.closed) {
			st.closed = false;
			st.attempts = 0;
		}

		const wanted = new Set(symbols);
		if (st.socket && st.ready) {
			// LIVE DIFF: push deltas over the established socket (the DOs
			// ref-count per symbol) — no teardown/reconnect churn on holdings
			// or watchlist changes.
			for (const sym of wanted) {
				if (!st.subscribed.has(sym)) {
					st.subscribed.add(sym);
					try {
						st.socket.send(JSON.stringify({ action: 'subscribe', symbol: sym }));
					} catch {
						/* socket hiccup — the onclose path reconnects with the full set */
					}
				}
			}
			for (const sym of st.subscribed) {
				if (!wanted.has(sym)) {
					st.subscribed.delete(sym);
					try {
						st.socket.send(JSON.stringify({ action: 'unsubscribe', symbol: sym }));
					} catch {
						/* ignore */
					}
				}
			}
			return;
		}

		// Hard-replace before (re)connecting: a pending backoff timer or a
		// mid-handshake socket would otherwise leak a second live stream whose
		// trades keep flowing after `onDestroy` closed only the tracked one.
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

		// (Re)connect with the full wanted set.
		st.subscribed = new Set(symbols);
		setStatus(slot, 'connecting');
		void connect();
	};

	// --- Stock stream: live during the US cash session -----------------------
	$effect(() => {
		const { stocks } = splitSymbols(getSymbols());
		const signedIn = auth.isSignedIn;
		const open = marketOpen;

		// No stock stream outside market hours, when signed out, or with no
		// stock holdings. Prices stay intact (last-known marks).
		if (!signedIn || !open || !workerUrl) {
			teardown('stocks');
			return;
		}
		ensureStream('stocks', stocks);
	});

	// --- Crypto stream: 24/7 --------------------------------------------------
	$effect(() => {
		const { crypto } = splitSymbols(getSymbols());
		const signedIn = auth.isSignedIn;

		if (!signedIn || !workerUrl) {
			teardown('crypto');
			return;
		}
		ensureStream('crypto', crypto);
	});

	// Shared flush loop runs while the hook is alive.
	$effect(() => {
		if (!flushTimer) flushTimer = setInterval(flush, FLUSH_MS);
	});

	// 60s re-assert heartbeat: DO eviction drops in-memory dynamic-delivery
	// registries; re-sending subscribe is idempotent server-side and restores
	// both the refcount and trade delivery for runtime-added symbols. Skipped
	// while the tab is hidden (nothing to render; the reconnect path
	// re-subscribes with the full set when the socket drops in the meantime).
	const REASSERT_MS = 60_000;
	let reassertTimer: ReturnType<typeof setInterval> | null = null;
	$effect(() => {
		if (reassertTimer) return;
		reassertTimer = setInterval(() => {
			if (typeof document !== 'undefined' && document.hidden) return;
			for (const slot of ['stocks', 'crypto'] as const) {
				const st = slots[slot];
				if (!st.socket || !st.ready) continue;
				for (const sym of st.subscribed) {
					try {
						st.socket.send(JSON.stringify({ action: 'subscribe', symbol: sym }));
					} catch {
						/* onclose path handles recovery */
					}
				}
			}
		}, REASSERT_MS);
	});

	// Final teardown on component destroy. The stream effects deliberately
	// return NO cleanup so symbol-set changes don't drop the sockets —
	// onDestroy is the only full-teardown path.
	onDestroy(() => {
		teardown('stocks');
		teardown('crypto');
		if (flushTimer) clearInterval(flushTimer);
		flushTimer = null;
		if (reassertTimer) clearInterval(reassertTimer);
		reassertTimer = null;
		flush();
	});

	return {
		get prices() {
			return prices;
		},
		get status() {
			return status;
		},
		get lastTradeAt() {
			return lastTradeAt;
		}
	};
}
