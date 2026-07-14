import type { PageServerLoad } from './$types';
import { loadSymbolNews, loadFilings, type SymbolNewsResult } from '$lib/queries/news';
import type { UnifiedNewsItem } from '$lib/api/news';

export const load: PageServerLoad = async ({ params, fetch }) => {
	const symbol = (params.symbol ?? '').toUpperCase();
	const [newsRes, filingsRes] = await Promise.allSettled([
		loadSymbolNews(symbol, fetch),
		loadFilings(symbol, undefined, fetch)
	]);
	return {
		symbol,
		initialSymbolNews: newsRes.status === 'fulfilled' ? newsRes.value : undefined,
		initialFilings: filingsRes.status === 'fulfilled' ? filingsRes.value : undefined
	};
};
