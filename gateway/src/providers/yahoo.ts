/**
 * Yahoo Finance OHLCV fetcher for the Worker runtime.
 *
 * Mirrors the SvelteKit `src/lib/api/yahoo-finance.ts` logic: crumb/cookie
 * authentication → chart API → candle cleaning. Crumb is cached at two
 * levels: module-level (per-isolate) and D1 `yahoo_crumb` (cross-isolate)
 * so new isolates don't re-fetch the Yahoo homepage unnecessarily.
 */
import type { Env } from '../env';

const YF_BASE = 'https://query1.finance.yahoo.com';

/** Crumb TTL — 6 hours. Yahoo crumbs are long-lived; 1h was unnecessarily aggressive. */
const CRUMB_TTL_MS = 6 * 60 * 60 * 1000;

let crumbCache: { crumb: string; cookie: string; ts: number } | null = null;

async function fetchCrumb(): Promise<{ crumb: string; cookie: string }> {
	const res = await fetch(`${YF_BASE}/`, { redirect: 'follow' });
	const cookie = (res.headers as any).getSetCookie?.()?.join('; ') || '';
	const html = await res.text();
	const crumbMatch = html.match(/"CrumbStore":\{"crumb":"([^"]+)"\}/);
	const crumb = crumbMatch?.[1] || '';
	return { crumb, cookie };
}

async function getCrumb(env?: Env): Promise<{ crumb: string; cookie: string }> {
	if (crumbCache && Date.now() - crumbCache.ts < CRUMB_TTL_MS && crumbCache.crumb) {
		return { crumb: crumbCache.crumb, cookie: crumbCache.cookie };
	}
	if (env?.DB) {
		try {
			const row = await env.DB.prepare('SELECT crumb, cookie, ts FROM yahoo_crumb WHERE id = 1').first<{ crumb: string; cookie: string; ts: number }>();
			if (row && Date.now() - row.ts < CRUMB_TTL_MS && row.crumb) {
				crumbCache = { crumb: row.crumb, cookie: row.cookie, ts: row.ts };
				return { crumb: row.crumb, cookie: row.cookie };
			}
		} catch {}
	}
	const result = await fetchCrumb();
	if (!result.crumb) {
		if (env?.DB) {
			try {
				const stale = await env.DB.prepare('SELECT crumb, cookie FROM yahoo_crumb WHERE id = 1').first<{ crumb: string; cookie: string }>();
				if (stale?.crumb) {
					crumbCache = { crumb: stale.crumb, cookie: stale.cookie, ts: Date.now() };
					return { crumb: stale.crumb, cookie: stale.cookie };
				}
			} catch {}
		}
		crumbCache = null;
		throw new Error('Yahoo Finance: failed to obtain crumb');
	}
	crumbCache = { ...result, ts: Date.now() };
	if (env?.DB) {
		await env.DB.prepare(
			'INSERT OR REPLACE INTO yahoo_crumb (id, crumb, cookie, ts) VALUES (1, ?, ?, ?)'
		).bind(result.crumb, result.cookie, Date.now()).run().catch(() => {});
	}
	return result;
}

/** Pre-warm the Yahoo crumb cache (called from pre-market cron). */
export async function warmCrumb(env: Env): Promise<void> {
	try {
		const result = await fetchCrumb();
		if (result.crumb) {
			crumbCache = { ...result, ts: Date.now() };
			await env.DB.prepare(
				'INSERT OR REPLACE INTO yahoo_crumb (id, crumb, cookie, ts) VALUES (1, ?, ?, ?)'
			).bind(result.crumb, result.cookie, Date.now()).run().catch(() => {});
			console.log('[crumb] pre-warmed successfully');
		}
	} catch (e) {
		console.error('[crumb] pre-warm failed:', e);
	}
}

export interface OHLCVCandle {
	date: string;
	open: number;
	high: number;
	low: number;
	close: number;
	volume: number;
}

function cleanCandles(
	timestamps: number[],
	q: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }
): OHLCVCandle[] {
	let lastVol = 0;
	const out: OHLCVCandle[] = [];
	for (let i = 0; i < timestamps.length; i++) {
		const volRaw = q.volume?.[i];
		if (typeof volRaw === 'number' && Number.isFinite(volRaw)) lastVol = volRaw;
		const o = q.open?.[i] ?? null;
		const h = q.high?.[i] ?? null;
		const l = q.low?.[i] ?? null;
		const c = q.close?.[i] ?? null;
		if (![o, h, l, c].every((v) => typeof v === 'number' && Number.isFinite(v)) || (c as number) <= 0) continue;
		out.push({
			date: new Date(timestamps[i] * 1000).toISOString().split('T')[0],
			open: o as number,
			high: h as number,
			low: l as number,
			close: c as number,
			volume: lastVol
		});
	}
	return out;
}

export async function fetchYahooHistory(
	env: Env | undefined,
	symbol: string,
	range: string,
	interval: string
): Promise<OHLCVCandle[]> {
	let crumb = '';
	let cookie = '';
	try {
		const c = await getCrumb(env);
		crumb = c.crumb;
		cookie = c.cookie;
	} catch {
		/* proceed without crumb */
	}

	const url = new URL(`${YF_BASE}/v8/finance/chart/${symbol}`);
	url.searchParams.set('range', range);
	url.searchParams.set('interval', interval);
	if (crumb) url.searchParams.set('crumb', crumb);

	const res = await fetch(url.toString(), {
		signal: AbortSignal.timeout(8000),
		headers: {
			'User-Agent':
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
			...(cookie ? { Cookie: cookie } : {})
		}
	});

	if (!res.ok) {
		crumbCache = null;
		throw new Error(`Yahoo Finance ${res.status}`);
	}

	const data: any = await res.json();
	const result = data?.chart?.result?.[0];
	if (!result) return [];

	const timestamps: number[] = result.timestamp || [];
	const q = result.indicators?.quote?.[0] || {};
	return cleanCandles(timestamps, q);
}
