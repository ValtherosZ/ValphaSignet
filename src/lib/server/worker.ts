/**
 * Server-side client for the Cloudflare Worker market-data gateway.
 *
 * The BFF (cron, `/api/warm/trigger`) calls the gateway server-to-server with
 * the `INTERNAL_API_SECRET` bearer — the gateway verifies it (see
 * `gateway/src/auth.ts`). Mirrors the role of the old `engine.ts` (which it
 * replaces once the Vercel Rust Lambda is removed).
 *
 * The gateway URL comes from `WORKER_URL` (server-only) falling back to
 * `VITE_WORKER_URL` (which Vercel also exposes to `process.env` at runtime).
 * Returns `null` when unconfigured so callers can degrade gracefully.
 */

const WORKER_URL = process.env.WORKER_URL || process.env.VITE_WORKER_URL || '';
const INTERNAL_SECRET = process.env.INTERNAL_API_SECRET || '';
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
