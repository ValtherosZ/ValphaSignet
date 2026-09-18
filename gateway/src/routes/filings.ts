/**
 * `GET /filings/:symbol?form=&limit=` — SEC EDGAR filing history.
 *
 * Cached in API_CACHE for 1h (filings change at most a few times a day).
 * The CIK lookup map (SEC company_tickers.json, ~6MB) is cached per-isolate
 * for 24h — previously the BFF re-downloaded it on every cold start, which
 * alone cost 3-6s per request.
 *
 * Response shape mirrors the BFF route exactly (camelCase SECFiled).
 */
import type { Env } from '../env';
import { kvGet, kvPut } from '../lib/kv-cache';

const TTL_SECS = 60 * 60;
const SEC_HEADERS = {
	'User-Agent': 'ValphaSignet Dashboard contact@valphasignet.dev',
	Accept: 'application/json'
};
const CACHE_OK = { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' };

export interface SECFiled {
	form: string;
	filingDate: string;
	reportDate: string;
	primaryDocument: string;
	primaryDocDescription: string;
	accessionNumber: string;
	cik: string;
}

/** Per-isolate ticker→CIK map, refreshed at most daily. */
let cikMap: { map: Map<string, string>; at: number } | null = null;
const CIK_MAP_TTL_MS = 24 * 60 * 60 * 1000;

async function lookupCIK(symbol: string): Promise<string | null> {
	if (cikMap && Date.now() - cikMap.at < CIK_MAP_TTL_MS) {
		return cikMap.map.get(symbol) ?? null;
	}
	try {
		const res = await fetch('https://www.sec.gov/files/company_tickers.json', {
			headers: SEC_HEADERS,
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) return cikMap?.map.get(symbol) ?? null;
		const data = (await res.json()) as Record<string, { ticker?: string; cik_str?: number }>;
		const map = new Map<string, string>();
		for (const entry of Object.values(data)) {
			if (entry?.ticker && entry.cik_str) {
				map.set(entry.ticker.toUpperCase(), String(entry.cik_str).padStart(10, '0'));
			}
		}
		cikMap = { map, at: Date.now() };
		return map.get(symbol) ?? null;
	} catch {
		return cikMap?.map.get(symbol) ?? null;
	}
}

export async function handleFilings(env: Env, symbolRaw: string, search: URLSearchParams): Promise<Response> {
	const sym = symbolRaw.toUpperCase().trim();
	if (!/^[A-Z0-9.-]{1,10}$/.test(sym)) {
		return Response.json([]);
	}
	const form = search.get('form') || undefined;
	const limit = Math.min(parseInt(search.get('limit') || '10') || 10, 40);

	const kvKey = `filings:${sym}:${form ?? 'all'}:${limit}`;
	const kvCached = await kvGet<SECFiled[]>(env, kvKey);
	if (kvCached) {
		return Response.json(kvCached, { headers: CACHE_OK });
	}

	const cik = await lookupCIK(sym);
	if (!cik) return Response.json([]);

	try {
		const res = await fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
			headers: SEC_HEADERS,
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) return Response.json([]);
		const data = (await res.json()) as {
			filings?: { recent?: { form?: string[]; filingDate?: string[]; reportDate?: string[]; primaryDocument?: string[]; primaryDocDescription?: string[]; accessionNumber?: string[] } };
		};
		const recent = data.filings?.recent;
		if (!recent?.form) return Response.json([]);

		const results: SECFiled[] = [];
		for (let i = 0; i < recent.form.length && results.length < limit; i++) {
			if (form && recent.form[i] !== form) continue;
			results.push({
				form: recent.form[i],
				filingDate: recent.filingDate?.[i] ?? '',
				reportDate: recent.reportDate?.[i] ?? '',
				primaryDocument: recent.primaryDocument?.[i] ?? '',
				primaryDocDescription: recent.primaryDocDescription?.[i] ?? '',
				accessionNumber: recent.accessionNumber?.[i] ?? '',
				cik
			});
		}

		await kvPut(env, kvKey, results, TTL_SECS).catch(() => {});
		return Response.json(results, { headers: CACHE_OK });
	} catch {
		// Upstream failure — serve empty, uncached (retry next request).
		return Response.json([]);
	}
}
