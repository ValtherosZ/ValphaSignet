/**
 * `useLiveQuotes(getSymbols)` — multi-symbol live trade stream for the dashboard.
 *
 * Sibling of `useLiveTrades` (which streams ONE symbol for a chart). This hook
 * opens a SINGLE WebSocket to the gateway's `/ws/quotes?symbols=…` and keeps a
 * `symbol -> last trade price` map that callers merge into their quotes.
 *
 * Market-hours gate: the US cash session (09:30–16:00 ET, see
 * `src/lib/market-hours.ts`) is the only window with live trades, so the socket
 * is opened then and torn down at the close. When the market reopens, a 60s
 * re-check timer flips a `$state` flag and the effect reconnects.
 *
 * Prices are KEPT when the market closes — they're valid last-known marks and
 * the holdings table already renders stale quotes gracefully (see `_stale`).
 *
 * MUST be called during a component's initialization (it calls `useAuth`).
 */
import { useAuth } from '$lib/auth/clerk.svelte';
import { isMarketOpen } from '$lib/market-hours';
import { liveStatusRef, type LiveStatus } from './live-status';

const FLUSH_MS = 250;
const RECONNECT_MAX_MS = 15_000;
const MARKET_RECHECK_MS = 60_000;

export interface LiveQuotes {
	/** Latest trade price per symbol (last-known while market closed). */
	prices: Readonly<Record<string, number>>;
	/** Socket state: 'idle' (no holdings/closed market), 'connecting', 'open', 'closed' (lost). */
	status: LiveStatus;
	/** Epoch ms of the most recent trade across all symbols, or null. */
	lastTradeAt: number | null;
}

/** Mirrors the gateway's MAX_WS_SYMBOLS (ws-quotes.ts) — over the cap the
 * upgrade is rejected with 400, which would loop the reconnect backoff. */
const MAX_WS_SYMBOLS = 25;

function normalize(symbols: string[]): string[] {
	const list = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter((s) => s.length > 0))].sort();
	if (list.length > MAX_WS_SYMBOLS) {
		console.warn(
			`[live-quotes] ${list.length} symbols exceeds the WS cap (${MAX_WS_SYMBOLS}) — streaming the first ${MAX_WS_SYMBOLS}; the rest refresh via polling.`
		);
		return list.slice(0, MAX_WS_SYMBOLS);
	}
	return list;
}

export function useLiveQuotes(getSymbols: () => string[]): LiveQuotes {
	const auth = useAuth();

	let prices = $state<Record<string, number>>({});
	let status = $state<LiveStatus>('idle');
	let lastTradeAt = $state<number | null>(null);

	// Every local transition is mirrored into the shared non-reactive box so
	// the quotes query's poll cadence (portfolio.svelte.ts) can react to the
	// stream's health without a reactive dependency on this hook.
	const setStatus = (next: LiveStatus): void => {
		status = next;
		liveStatusRef.status = next;
	};

	// Reactive market-hours flag. A 60s interval re-evaluates `isMarketOpen()`;
	// when it flips, the stream `$effect` below tears down (close) or reconnects
	// (open). Reads of `marketOpen` inside that effect are the reactive dep.
	let marketOpen = $state(isMarketOpen());
	$effect(() => {
		const timer = setInterval(() => {
			marketOpen = isMarketOpen();
		}, MARKET_RECHECK_MS);
		return () => clearInterval(timer);
	});

	$effect(() => {
		const symbols = normalize(getSymbols());
		const workerUrl = import.meta.env.VITE_WORKER_URL as string | undefined;
		const signedIn = auth.isSignedIn;
		const open = marketOpen;

		// No stream outside market hours, when signed out, or with no holdings.
		// Prices are intentionally left intact (last-known marks).
		if (!signedIn || !open || symbols.length === 0 || !workerUrl) {
			setStatus('idle');
			return;
		}

		setStatus('connecting');

		let socket: WebSocket | null = null;
		let closed = false;
		let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
		let attempts = 0;

		// Non-reactive trade buffer; flushed to `prices` on a throttle so a
		// burst of trades across many symbols coalesces into ~4 renders/sec.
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
		const flushTimer = setInterval(flush, FLUSH_MS);

		const connect = async (): Promise<void> => {
			if (closed) return;
			const token = await auth.getToken();
			if (closed) return;
			if (!token) {
				setStatus('closed');
				scheduleReconnect();
				return;
			}

			const url = `${workerUrl}/ws/quotes?symbols=${encodeURIComponent(
				symbols.join(',')
			)}&token=${encodeURIComponent(token)}`;
			const ws = new WebSocket(url);
			socket = ws;

			ws.onopen = () => {
				attempts = 0;
			};

			ws.onmessage = (ev) => {
				let msg: { type?: string; status?: LiveStatus; symbol?: string; price?: number; time?: number };
				try {
					msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
				} catch {
					return;
				}
			if (msg.type === 'status' && msg.status) {
				setStatus(msg.status);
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
				if (closed) return;
				flush();
				setStatus('closed');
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

		const scheduleReconnect = (): void => {
			if (closed) return;
			// Don't fight a closed market — the 60s re-check handles re-open.
			if (!isMarketOpen()) {
				setStatus('idle');
				return;
			}
			// Clear any pending timer first — two rapid onclose paths must not
			// leak the earlier timer (double connect → two sockets).
			if (reconnectTimer) clearTimeout(reconnectTimer);
			const delay = Math.min(RECONNECT_MAX_MS, 1000 * 2 ** attempts);
			attempts += 1;
			reconnectTimer = setTimeout(() => void connect(), delay);
		};

		void connect();

		return () => {
			closed = true;
			if (reconnectTimer) clearTimeout(reconnectTimer);
			clearInterval(flushTimer);
			if (socket) {
				socket.onclose = null;
				try {
					socket.close();
				} catch {
					/* ignore */
				}
			}
			setStatus('idle');
		};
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
