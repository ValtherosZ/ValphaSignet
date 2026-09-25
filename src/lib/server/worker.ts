import { env } from '$env/dynamic/private';
/**
 * Server-side client for the Cloudflare Worker market-data gateway.
 *
 * The BFF (cron, `/api/warm/trigger`) calls the gateway server-to-server with
 * the `INTERNAL_API_SECRET` bearer — the gateway verifies it (see
 * `gateway/src/auth.ts`).
 *
 * The gateway URL comes from `WORKER_URL` (server-only) falling back to
 * `VITE_WORKER_URL` (which Vercel also exposes to the dynamic env at runtime).
 * Returns `null` when unconfigured so callers can degrade gracefully.
 */

const WORKER_URL = env.WORKER_URL || env.VITE_WORKER_URL || '';
const INTERNAL_SECRET = env.INTERNAL_API_SECRET || '';
const TIMEOUT = 10_000;
const HISTORY_TIMEOUT = 6_000;

export function workerUrl(): string {
	return WORKER_URL.replace(/\/+$/, '');
}

export function workerConfigured(): boolean {
	return !!workerUrl() && !!INTERNAL_SECRET;
}

/** Gateway `CachedQuote` wire shape (snake_case). */
export interface WorkerQuote {
	symbol: string;
	price: number;
	change: number;
	change_percent: number;
	high: number;
	low: number;
	open: number;
	previous_close: number;
	updated_at?: string;
}

/** `GET /quotes/batch` response — fresh wins over stale for the same symbol. */
export interface WorkerBatchResponse {
	fresh: WorkerQuote[];
	stale: WorkerQuote[];
	missing: string[];
}

export interface WorkerWarmResult {
	ok: boolean;
	fresh: number;
	failed: number;
	ms: number;
	skipped?: boolean;
	reason?: string;
	error?: string;
}

/** Finnhub recommendation consensus (mirrors gateway `RecommendationResponse`). */
export interface RecommendationResponse {
	symbol: string;
	period: string | null;
	strongBuy: number;
	buy: number;
	hold: number;
	sell: number;
	strongSell: number;
	total: number;
	trend?: { period: string; score: number; total: number }[];
}

/** Upcoming earnings calendar item (mirrors gateway `EarningsCalendarItem`). */
export interface EarningsCalendarItem {
	symbol: string;
	name: string;
	date: string;
	time: 'BMO' | 'AMC' | null;
	epsEstimated: number | null;
	marketCap: number;
}

export interface WorkerHistoryCandle {
	date: string;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

/** Fetch batch quotes; returns the raw `{fresh, stale, missing}` or `null`. */
export async function getWorkerQuotes(
	symbols: string[]
): Promise<WorkerBatchResponse | null> {
	if (!workerConfigured() || symbols.length === 0) return null;
	try {
		const res = await fetch(
			`${workerUrl()}/quotes/batch?symbols=${encodeURIComponent(symbols.join(','))}`,
			{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(TIMEOUT) }
		);
		if (!res.ok) return null;
		return (await res.json()) as WorkerBatchResponse;
	} catch {
		return null;
	}
}

/**
 * Flatten a gateway batch response into the `symbol -> camelCase quote` map the
 * BFF `/api/quotes` used to return (fresh wins over stale). Keeps consumers
 * (e.g. the alert evaluator's `resolveValue`, which reads `changePercent`)
 * unchanged.
 */
export function workerBatchToFlat(batch: WorkerBatchResponse): Record<string, {
	price: number;
	change: number;
	changePercent: number;
	high: number;
	low: number;
	open: number;
	previousClose: number;
}> {
	const out: Record<string, {
		price: number;
		change: number;
		changePercent: number;
		high: number;
		low: number;
		open: number;
		previousClose: number;
	}> = {};
	const map = (q: WorkerQuote) => ({
		price: q.price,
		change: q.change,
		changePercent: q.change_percent,
		high: q.high,
		low: q.low,
		open: q.open,
		previousClose: q.previous_close
	});
	for (const q of batch.fresh ?? []) out[q.symbol] = map(q);
	for (const q of batch.stale ?? []) if (!out[q.symbol]) out[q.symbol] = map(q);
	return out;
}

/** Force-refresh the gateway cache (backs the dashboard "Refresh data" button). */
export async function workerRefresh(): Promise<WorkerWarmResult | null> {
	if (!workerConfigured()) return null;
	try {
		const res = await fetch(`${workerUrl()}/admin/refresh`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${INTERNAL_SECRET}` },
			signal: AbortSignal.timeout(60_000)
		});
		if (!res.ok) return null;
		return (await res.json()) as WorkerWarmResult;
	} catch {
		return null;
	}
}

/** Purge a user's rows from gateway D1 storage (account deletion flow). */
export async function purgeWorkerUserData(userId: string): Promise<boolean> {
	if (!workerConfigured()) return false;
	try {
		const res = await fetch(`${workerUrl()}/admin/purge-user`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${INTERNAL_SECRET}`, 'Content-Type': 'application/json' },
			body: JSON.stringify({ userId }),
			signal: AbortSignal.timeout(8_000)
		});
		return res.ok;
	} catch {
		return false;
	}
}

/** Fetch cached OHLCV history from the gateway (L1 Cache → L2 D1 → L3 Yahoo). */
export async function getWorkerHistory(
	symbol: string,
	range: string,
	interval: string
): Promise<WorkerHistoryCandle[] | null> {
	if (!workerConfigured()) return null;
	try {
		const res = await fetch(
			`${workerUrl()}/history/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`,
			{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(HISTORY_TIMEOUT) }
		);
		if (!res.ok) return null;
		return (await res.json()) as WorkerHistoryCandle[];
	} catch {
		return null;
	}
}

/** Fetch per-symbol company news from the gateway (D1 cached, Finnhub fallback). */
export async function getWorkerSymbolNews(symbol: string): Promise<unknown[] | null> {
	if (!workerConfigured()) return null;
	try {
		const res = await fetch(
			`${workerUrl()}/news/${encodeURIComponent(symbol)}`,
			{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(8_000) }
		);
		if (!res.ok) return null;
		const json = await res.json();
		return Array.isArray(json) ? json : null;
	} catch {
		return null;
	}
}

/** Fetch recommendation consensus from the gateway (API_CACHE → Finnhub, budget-gated). */
export async function getWorkerRecommendations(
	symbol: string
): Promise<RecommendationResponse | null> {
	if (!workerConfigured()) return null;
	try {
		const res = await fetch(
			`${workerUrl()}/recommendations/${encodeURIComponent(symbol)}`,
			{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(8_000) }
		);
		if (!res.ok) return null;
		return (await res.json()) as RecommendationResponse;
	} catch {
		return null;
	}
}

/** Fetch earnings calendar from the gateway (API_CACHE → Finnhub, budget-gated). */
export async function getWorkerEarningsCalendar(
	from: string,
	to: string
): Promise<{ earnings: EarningsCalendarItem[] } | null> {
	if (!workerConfigured()) return null;
	try {
		const res = await fetch(
			`${workerUrl()}/earnings-calendar?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
			{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(8_000) }
		);
		if (!res.ok) return null;
		return (await res.json()) as { earnings: EarningsCalendarItem[] };
	} catch {
		return null;
	}
}

/** SEC filing from the gateway (API_CACHE 1h — skips the 6MB CIK download). */
export async function getWorkerFilings(
	symbol: string,
	form?: string,
	limit = 10
): Promise<unknown[] | null> {
	if (!workerConfigured()) return null;
	try {
		const params = new URLSearchParams({ limit: String(limit) });
		if (form) params.set('form', form);
		const res = await fetch(
			`${workerUrl()}/filings/${encodeURIComponent(symbol)}?${params}`,
			{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(10_000) }
		);
		if (!res.ok) return null;
		const json = await res.json();
		return Array.isArray(json) ? json : null;
	} catch {
		return null;
	}
}

/**
 * General market news from the gateway's Yahoo route (Worker egress reaches
 * Yahoo where Vercel serverless IPs get challenged). Returns `null` when the
 * Worker is unconfigured/unreachable so the caller can fall back to a direct
 * Yahoo fetch; `[]` when Yahoo itself served no items.
 */
export async function getWorkerYahooMarketNews(limit: number): Promise<unknown[] | null> {
	if (!workerConfigured()) return null;
	try {
		const res = await fetch(`${workerUrl()}/news-yahoo?limit=${limit}`, {
			headers: { Authorization: `Bearer ${INTERNAL_SECRET}` },
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) return null;
		const json = await res.json();
		return Array.isArray(json) ? json : null;
	} catch {
		return null;
	}
}

/** Normalized Yahoo search result (mirrors gateway `YahooSearchResult`). */
export interface WorkerSearchResult {
	symbol: string;
	name: string;
	exchange: string;
	exchange_display: string;
	type: string;
	type_display: string;
}

/**
 * Symbol search from the gateway's Yahoo route (KV-cached 60s on the Worker).
 * Extends `/api/screener` coverage to international listings, ETFs, etc.
 * Returns `null` when the Worker is unconfigured/unreachable; `[]` when
 * Yahoo itself served no quotes.
 */
export async function getWorkerSearch(q: string, limit: number): Promise<WorkerSearchResult[] | null> {
	if (!workerConfigured()) return null;
	try {
		const res = await fetch(
			`${workerUrl()}/search/${encodeURIComponent(q)}?limit=${limit}`,
			{ headers: { Authorization: `Bearer ${INTERNAL_SECRET}` }, signal: AbortSignal.timeout(8_000) }
		);
		if (!res.ok) return null;
		const json = await res.json();
		return Array.isArray(json) ? (json as WorkerSearchResult[]) : null;
	} catch {
		return null;
	}
}
