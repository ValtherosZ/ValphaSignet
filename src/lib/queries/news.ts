import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import { POLL } from '$lib/config/polling';
import {
	normalizeFinnhub,
	normalizeYahoo,
	normalizeFMP,
	normalizeSEC,
	dedupeNews,
	type UnifiedNewsItem,
} from '$lib/api/news';

export function normalizeMarketNewsResponse(data: unknown[]): UnifiedNewsItem[] {
	const mapped = (data as Record<string, unknown>[]).map((n) =>
		normalizeFinnhub({
			headline: (n.headline as string) || '',
			source: (n.source as string) || '',
			url: (n.url as string) || '',
			image: (n.image as string) || '',
			datetime: (n.datetime as number) || 0,
			summary: (n.summary as string) || '',
			related: (n.related as string) || '',
		})
	);
	// Dedup by ID — prevents Svelte each_key_duplicate when Finnhub returns
	// articles with the same URL (syndicated content).
	const seen = new Set<string>();
	return mapped.filter((item) => {
		if (seen.has(item.id)) return false;
		seen.add(item.id);
		return true;
	});
}

export type SymbolNewsResult = { items: UnifiedNewsItem[]; partialFailure: boolean };

export async function loadMarketNews(
	limit: number,
	fetchFn: typeof fetch = fetch
): Promise<UnifiedNewsItem[]> {
	// Injected fetchFn stays: SSR loads pass SvelteKit's fetch for cookie
	// forwarding + request dedup — the SDK browser transport would bypass it.
	// Blend: Yahoo-first so its photo version wins the dedupe when the same
	// story runs on both wires (Finnhub/Reuters items only carry a logo).
	const [fhRes, yfRes] = await Promise.all([
		fetchFn(`/api/market-news?limit=${limit}`).catch(() => null),
		fetchFn(`/api/yf/market-news?limit=${limit}`).catch(() => null)
	]);
	const finnhub = fhRes?.ok ? normalizeMarketNewsResponse(await fhRes.json()) : [];
	const yahoo = yfRes?.ok
		? ((await yfRes.json()) as unknown[]).map((n) =>
				normalizeYahoo(n as Parameters<typeof normalizeYahoo>[0])
			)
		: [];
	const merged = dedupeNews([...yahoo, ...finnhub]);
	if (merged.length === 0 && !fhRes?.ok && !yfRes?.ok) {
		throw new Error('Failed to load market news');
	}
	return merged.slice(0, limit);
}

export async function loadSymbolNews(
	symbol: string,
	fetchFn: typeof fetch = fetch
): Promise<SymbolNewsResult> {
	const [yfRes, fmpRes] = await Promise.all([
		fetchFn(`/api/yf/news?symbol=${encodeURIComponent(symbol)}`).catch(() => null),
		fetchFn(`/api/fmp/news?symbol=${encodeURIComponent(symbol)}`).catch(() => null),
	]);
	const yfOk = !!yfRes?.ok;
	const fmpOk = !!fmpRes?.ok;
	const yfRaw = yfOk ? ((await yfRes!.json()) as Record<string, unknown>[]) : [];
	// `/api/yf/news` returns Finnhub company-news shape when the Worker path
	// hits (headline/source/url/image) but Yahoo shape on its direct fallback
	// (title/publisher/link/thumbnail). Detect per item and normalize with the
	// matching mapper — feeding Finnhub items into normalizeYahoo produced
	// blank titles + a bogus "Yahoo Finance" source.
	const yf = yfRaw.map((n) =>
		typeof n.headline === 'string'
			? normalizeFinnhub({
					headline: (n.headline as string) || '',
					source: (n.source as string) || '',
					url: (n.url as string) || '',
					image: (n.image as string) || '',
					datetime: (n.datetime as number) || 0,
					summary: (n.summary as string) || '',
					related: (n.related as string) || ''
				})
			: normalizeYahoo(n as Parameters<typeof normalizeYahoo>[0])
	);
	const fmp = fmpOk
		? ((await fmpRes!.json()) as Record<string, unknown>[]).map((n) =>
				normalizeFMP(n as Parameters<typeof normalizeFMP>[0])
			)
		: [];
	const merged = dedupeNews([...yf, ...fmp]);
	if (merged.length === 0 && !yfOk && !fmpOk) {
		throw new Error(`Failed to load news for ${symbol}`);
	}
	return { items: merged, partialFailure: yfOk !== fmpOk };
}

export async function loadFilings(
	symbol: string,
	form: string | undefined,
	fetchFn: typeof fetch = fetch
): Promise<UnifiedNewsItem[]> {
	const params = new URLSearchParams({ symbol, limit: '10' });
	if (form) params.set('form', form);
	const res = await fetchFn(`/api/sec/filings?${params}`);
	if (!res.ok) throw new Error('Failed to load SEC filings');
	const data: unknown = await res.json();
	if (!Array.isArray(data)) return [];
	return (data as Record<string, unknown>[]).map((n) =>
		normalizeSEC({
			form: (n.form as string) || '',
			filingDate: (n.filingDate as string) || '',
			primaryDocument: (n.primaryDocument as string) || '',
			primaryDocDescription: (n.primaryDocDescription as string) || '',
			accessionNumber: (n.accessionNumber as string) || '',
			cik: (n.cik as string) || '',
			// Lets a row without a CIK still link to the company's filings.
			symbol,
		})
	);
}

export function marketNewsQueryOptions(limit = 15) {
	return queryOptions({
		queryKey: queryKeys.news.market(limit),
		queryFn: () => loadMarketNews(limit),
		staleTime: POLL.news,
		// ONE shared cadence for every consumer of a given limit (dashboard
		// card + BreakingNewsBanner both use limit 50 — previously the banner
		// ran its own ['news','market',50] query at 120s while the provider
		// cache only turns over every 5 min: 60% of those calls were waste).
		// POLL.news matches the Finnhub news cache — polling faster returns
		// identical payloads.
		refetchInterval: POLL.news,
		retry: 1,
	});
}

export function symbolNewsQueryOptions(symbol: string) {
	return queryOptions({
		queryKey: queryKeys.news.symbol(symbol),
		queryFn: () => loadSymbolNews(symbol),
		staleTime: POLL.news,
		retry: 1,
	});
}

export function secFilingsQueryOptions(symbol: string, form?: string) {
	return queryOptions({
		queryKey: queryKeys.news.filings(symbol, form),
		queryFn: () => loadFilings(symbol, form),
		staleTime: POLL.news,
		retry: 1,
	});
}
