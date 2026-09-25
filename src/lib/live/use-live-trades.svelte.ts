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
 * `points` array at most every `FLUSH_MS` (100ms). This coalesces trade bursts
 * so layerchart only re-renders ~10×/sec instead of once per trade.
 *
 * MUST be called during a component's initialization (it calls `useAuth`).
 */
import { useAuth } from '$lib/auth/clerk.svelte';
import { isCryptoSymbol } from '$lib/config/crypto';

export interface TradePoint {
	time: number;
	price: number;
}

export interface LiveCandle {
	time: number;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
	[key: string]: unknown;
}

// Canonical definition lives in the leaf `live-status.ts`; re-exported here
// for the existing importers (use-live-quotes, use-ws-alert).
export type { LiveStatus } from './live-status';
import type { LiveStatus } from './live-status';

const MAX_POINTS = 500;
const RECONNECT_MAX_MS = 15_000;
const FLUSH_MS = 100;
const DAY_MS = 86_400_000;

export interface LiveTrades {
	points: TradePoint[];
	status: LiveStatus;
	lastPrice: number | null;
	lastTradeAt: number | null;
	drainCandle: () => LiveCandle[];
}

export function useLiveTrades(getSymbol: () => string): LiveTrades {
	const auth = useAuth();

	let points = $state<TradePoint[]>([]);
	let status = $state<LiveStatus>('idle');
	let lastPrice = $state<number | null>(null);
	let lastTradeAt = $state<number | null>(null);

	// Non-reactive live candle. Mutated in `onmessage` per trade so the rAF
	// streaming loop reads it without any Svelte invalidation overhead.
	let candle: LiveCandle | null = null;
	let candleDirty = false;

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
		candle = null;
		candleDirty = false;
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

			// Crypto pairs ride the Coinbase bridge (Finnhub's stream is
			// stocks-only) — per-trade ticks on the stock/crypto detail pages.
			const route = isCryptoSymbol(symbol) ? '/ws/crypto' : '/ws/quotes';
			const url = `${workerUrl}${route}?symbol=${encodeURIComponent(
				symbol
			)}&token=${encodeURIComponent(token)}`;
			const ws = new WebSocket(url);
			socket = ws;

			ws.onopen = () => {
				attempts = 0;
			};

			ws.onmessage = (ev) => {
				let msg: {
					type?: string;
					status?: LiveStatus;
					price?: number;
					time?: number;
					volume?: number;
				};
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

					// Aggregate into the current UTC-day candle (matches the
					// date-only history axis via toUnix). Mutate in place; the
					// streaming loop drains it on the next frame.
					const bucket = Math.floor(t / DAY_MS) * DAY_MS / 1000;
					const volume = typeof msg.volume === 'number' ? msg.volume : 0;
					if (candle && candle.time === bucket) {
						if (msg.price > candle.high) candle.high = msg.price;
						if (msg.price < candle.low) candle.low = msg.price;
						candle.close = msg.price;
						candle.volume += volume;
					} else {
						candle = {
							time: bucket,
							open: msg.price,
							high: msg.price,
							low: msg.price,
							close: msg.price,
							volume
						};
					}
					candleDirty = true;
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
		},
		drainCandle() {
			if (!candle || !candleDirty) return [];
			candleDirty = false;
			return [candle];
		}
	};
}
