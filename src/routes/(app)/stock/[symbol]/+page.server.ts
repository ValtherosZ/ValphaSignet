import type { PageServerLoad } from './$types';
import { loadSymbolNews, loadFilings, type SymbolNewsResult } from '$lib/queries/news';
import type { UnifiedNewsItem } from '$lib/api/news';
import { withSsrTimeout } from '$lib/server/ssr-timeout';

export const load: PageServerLoad = async ({ params, fetch }) => {
	const symbol = (params.symbol ?? '').toUpperCase();
	// Bounded: an unbounded news/filings fetch used to stall this load (and
	// with it the stock page's first paint) for up to the function timeout.
	const [newsRes, filingsRes] = await Promise.allSettled([
		withSsrTimeout(loadSymbolNews(symbol, fetch), 4_000, 'stock-symbol-news'),
		withSsrTimeout(loadFilings(symbol, undefined, fetch), 4_000, 'stock-filings')
	]);
	return {
		symbol,
		initialSymbolNews: newsRes.status === 'fulfilled' ? newsRes.value : undefined,
		initialFilings: filingsRes.status === 'fulfilled' ? filingsRes.value : undefined
	};
};
