import { queryOptions } from '@tanstack/svelte-query';
import { queryKeys } from '$lib/queries/keys';
import { POLL } from '$lib/config/polling';
import {
	normalizeFinnhub,
	normalizeSEC,
	mergeSymbolNews,
	type UnifiedNewsItem,
} from '$lib/api/news';

async function fetchMarketNews(limit: number): Promise<UnifiedNewsItem[]> {
	const res = await fetch(`/api/market-news?limit=${limit}`);
	if (!res.ok) throw new Error('Failed to load market news');
	const data: unknown = await res.json();
	if (!Array.isArray(data)) return [];
	return (data as Record<string, unknown>[]).map((n) =>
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
}

async function fetchSymbolNews(symbol: string): Promise<UnifiedNewsItem[]> {
	const [yfRes, fmpRes] = await Promise.all([
		fetch(`/api/yf/news?symbol=${encodeURIComponent(symbol)}`).catch(() => null),
		fetch(`/api/fmp/news?symbol=${encodeURIComponent(symbol)}`).catch(() => null),
	]);
	const yf = yfRes?.ok ? ((await yfRes.json()) as unknown[]) : [];
	const fmp = fmpRes?.ok ? ((await fmpRes.json()) as unknown[]) : [];
	const merged = mergeSymbolNews(yf, fmp);
	if (merged.length === 0 && !yfRes?.ok && !fmpRes?.ok) {
		throw new Error(`Failed to load news for ${symbol}`);
	}
	return merged;
}

async function fetchFilings(symbol: string, form?: string): Promise<UnifiedNewsItem[]> {
	const params = new URLSearchParams({ symbol, limit: '10' });
	if (form) params.set('form', form);
	const res = await fetch(`/api/sec/filings?${params}`);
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
		queryFn: () => fetchMarketNews(limit),
		staleTime: POLL.news,
		retry: 1,
	});
}

export function symbolNewsQueryOptions(symbol: string) {
	return queryOptions({
		queryKey: queryKeys.news.symbol(symbol),
		queryFn: () => fetchSymbolNews(symbol),
		staleTime: POLL.news,
		retry: 1,
	});
}

export function secFilingsQueryOptions(symbol: string, form?: string) {
	return queryOptions({
		queryKey: queryKeys.news.filings(symbol, form),
		queryFn: () => fetchFilings(symbol, form),
		staleTime: POLL.news,
		retry: 1,
	});
}
