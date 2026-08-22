import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import { POLL } from '$lib/config/polling';
import {
	normalizeFinnhub,
	normalizeSEC,
	mergeSymbolNews,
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
	const res = await fetchFn(`/api/market-news?limit=${limit}`);
	if (!res.ok) throw new Error('Failed to load market news');
	const data: unknown = await res.json();
	if (!Array.isArray(data)) return [];
	return normalizeMarketNewsResponse(data);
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
	const yf = yfOk ? ((await yfRes!.json()) as unknown[]) : [];
	const fmp = fmpOk ? ((await fmpRes!.json()) as unknown[]) : [];
	const merged = mergeSymbolNews(yf, fmp);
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
		})
	);
}

export function marketNewsQueryOptions(limit = 15) {
	return queryOptions({
		queryKey: queryKeys.news.market(limit),
		queryFn: () => loadMarketNews(limit),
		staleTime: POLL.news,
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
