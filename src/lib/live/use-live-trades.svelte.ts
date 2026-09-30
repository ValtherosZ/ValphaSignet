/**
 * `useLiveTrades(getSymbol)` — browser-side hook over the gateway's
 * `/ws/quotes` + `/ws/crypto` WebSocket bridges for ONE symbol's chart.
 *
 * Sockets are owned by the module-level `live-trade-hub` (ONE per route
 * class, shared across every mounted hook): switching symbols pushes
 * subscribe/unsubscribe DELTAS over the same connection instead of a new
 * handshake per navigation — the gateway's per-IP handshake limiter turned
 * the old per-symbol sockets into a 429 reconnect prison under rapid
 * clicking. Reconnect backoff (module-level attempts + jitter + the 4001
 * rate-limit close code) also lives in the hub.
 *
 * Incoming trades accumulate in a non-reactive buffer and flush to the
 * reactive `points` array at most every `FLUSH_MS` (100ms). This coalesces
 * trade bursts so layerchart only re-renders ~10×/sec instead of once per
 * trade.
 *
 * MUST be called during a component's initialization (it calls `useAuth`).
 */
import { useAuth } from '$lib/auth/clerk.svelte';
import { setTradeTokenProvider, subscribeTrades, unsubscribeTrades, tradeRouteFor } from './live-trade-hub';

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

	// Non-reactive live candle. Mutated per trade so the rAF streaming loop
	// reads it without any Svelte invalidation overhead.
	let candle: LiveCandle | null = null;
	let candleDirty = false;

	$effect(() => {
		const symbol = getSymbol().trim().toUpperCase();
		const workerUrl = import.meta.env.VITE_WORKER_URL as string | undefined;
		if (!symbol || !auth.isSignedIn || !workerUrl) {
			status = 'idle';
			return;
		}

		// Non-reactive latest trade, flushed to the $state pair on the same
		// FLUSH_MS throttle as the points — a $state write per trade made the
		// chart header (currency Intl formatting + change recompute) churn on
		// every tick of busy symbols. ~10 header updates/sec is visually
		// identical and drops the reactive load to near zero.
		let rawPrice: number | null = null;
		let rawTradeAt: number | null = null;

		// Fresh series per symbol.
		points = [];
		lastPrice = null;
		lastTradeAt = null;
		candle = null;
		candleDirty = false;
		rawPrice = null;
		rawTradeAt = null;
		status = 'connecting';

		// Non-reactive trade buffer; flushed to `points` on a throttle.
		let buffer: TradePoint[] = [];
		const flushTimer = setInterval(() => {
			if (rawPrice !== null && rawPrice !== lastPrice) {
				lastPrice = rawPrice;
				lastTradeAt = rawTradeAt;
			}
			if (!buffer.length) return;
			const incoming = buffer;
			buffer = [];
			const keep = Math.max(0, MAX_POINTS - incoming.length);
			points = [...points.slice(-keep), ...incoming];
		}, FLUSH_MS);

		// Aggregate into the current UTC-day candle (matches the date-only
		// history axis via toUnix). Mutate in place; the streaming loop
		// drains it on the next frame.
		const onTrade = (t: { price: number; time: number; volume: number }): void => {
			rawPrice = t.price;
			rawTradeAt = t.time;
			buffer.push({ time: t.time, price: t.price });

			const bucket = Math.floor(t.time / DAY_MS) * (DAY_MS / 1000);
			if (candle && candle.time === bucket) {
				if (t.price > candle.high) candle.high = t.price;
				if (t.price < candle.low) candle.low = t.price;
				candle.close = t.price;
				candle.volume += t.volume;
			} else {
				candle = {
					time: bucket,
					open: t.price,
					high: t.price,
					low: t.price,
					close: t.price,
					volume: t.volume
				};
			}
			candleDirty = true;
		};

		const sub = {
			onTrade,
			onStatus: (s: LiveStatus) => {
				status = s;
			}
		};

		setTradeTokenProvider(() => auth.getToken());
		const route = tradeRouteFor(symbol);
		subscribeTrades(route, symbol, sub);

		return () => {
			unsubscribeTrades(route, symbol, sub);
			clearInterval(flushTimer);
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
