/**
 * `useLiveTrades(getSymbol)` — browser-side hook over the gateway's
 * `/ws/quotes` WebSocket bridge.
 *
 * Opens a WS to `${VITE_WORKER_URL}/ws/quotes?symbol=…&token=<clerk-jwt>`,
 * parses normalized trade messages (`{type:'trade', price, time, volume}`) and
 * exposes a reactive rolling window of price points for a shadcn/layerchart
 * line chart. Auto-reconnects with backoff; cleans up on symbol change/unmount.
 *
 * Incoming trades accumulate in a non-reactive buffer and flush to the reactive
 * `points` array at most every `FLUSH_MS` (250ms). This coalesces trade bursts
 * so layerchart only re-renders ~4×/sec instead of once per trade.
 *
 * MUST be called during a component's initialization (it calls `useAuth`).
 */
import { useAuth } from '$lib/auth/clerk.svelte';

export interface TradePoint {
	time: number;
	price: number;
}

export type LiveStatus = 'idle' | 'connecting' | 'open' | 'closed';

const MAX_POINTS = 200;
const RECONNECT_MAX_MS = 15_000;
const FLUSH_MS = 250;

export interface LiveTrades {
	points: TradePoint[];
	status: LiveStatus;
	lastPrice: number | null;
	lastTradeAt: number | null;
}

export function useLiveTrades(getSymbol: () => string): LiveTrades {
	const auth = useAuth();

	let points = $state<TradePoint[]>([]);
	let status = $state<LiveStatus>('idle');
	let lastPrice = $state<number | null>(null);
	let lastTradeAt = $state<number | null>(null);

	$effect(() => {
		const symbol = getSymbol().trim().toUpperCase();
		const workerUrl = import.meta.env.VITE_WORKER_URL as string | undefined;
		if (!symbol || !auth.isSignedIn || !workerUrl) {
			status = 'idle';
			return;
		}

		// Fresh series per symbol.
		points = [];
		lastPrice = null;
		lastTradeAt = null;
		status = 'connecting';

		let socket: WebSocket | null = null;
		let closed = false;
		let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
		let attempts = 0;

		// Non-reactive trade buffer; flushed to `points` on a throttle.
		let buffer: TradePoint[] = [];
		let flushTimer: ReturnType<typeof setInterval> | null = null;

		const flush = (): void => {
			if (!buffer.length) return;
			const incoming = buffer;
			buffer = [];
			const keep = Math.max(0, MAX_POINTS - incoming.length);
			points = [...points.slice(-keep), ...incoming];
		};

		flushTimer = setInterval(flush, FLUSH_MS);

		const connect = async (): Promise<void> => {
			const token = await auth.getToken();
			if (closed) return;
			if (!token) {
				status = 'closed';
				scheduleReconnect();
				return;
			}

			const url = `${workerUrl}/ws/quotes?symbol=${encodeURIComponent(
				symbol
			)}&token=${encodeURIComponent(token)}`;
			const ws = new WebSocket(url);
			socket = ws;

			ws.onopen = () => {
				attempts = 0;
			};

			ws.onmessage = (ev) => {
				let msg: { type?: string; status?: LiveStatus; price?: number; time?: number };
				try {
					msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
				} catch {
					return;
				}
				if (msg.type === 'status' && msg.status) {
					status = msg.status;
					return;
				}
				if (msg.type === 'trade' && typeof msg.price === 'number') {
					const t = msg.time ?? Date.now();
					lastPrice = msg.price;
					lastTradeAt = t;
					buffer.push({ time: t, price: msg.price });
				}
			};

			ws.onclose = () => {
				if (closed) return;
				// Flush any trailing trades before showing the reconnecting state.
				flush();
				status = 'closed';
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
			const delay = Math.min(RECONNECT_MAX_MS, 1000 * 2 ** attempts);
			attempts += 1;
			reconnectTimer = setTimeout(() => void connect(), delay);
		};

		void connect();

		return () => {
			closed = true;
			if (reconnectTimer) clearTimeout(reconnectTimer);
			if (flushTimer) clearInterval(flushTimer);
			if (socket) {
				socket.onclose = null;
				try {
					socket.close();
				} catch {
					/* ignore */
				}
			}
			status = 'idle';
		};
	});

	return {
		get points() {
			return points;
		},
		get status() {
			return status;
		},
		get lastPrice() {
			return lastPrice;
		},
		get lastTradeAt() {
			return lastTradeAt;
		}
	};
}
