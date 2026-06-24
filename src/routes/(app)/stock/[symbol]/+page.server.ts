import type { PageServerLoad } from './$types';
import { loadSymbolNews, loadFilings, type SymbolNewsResult } from '$lib/queries/news';
import type { UnifiedNewsItem } from '$lib/api/news';

export const load: PageServerLoad = async ({ params, fetch }) => {
	const symbol = (params.symbol ?? '').toUpperCase();
	let initialSymbolNews: SymbolNewsResult | undefined;
	let initialFilings: UnifiedNewsItem[] | undefined;
	try {
		initialSymbolNews = await loadSymbolNews(symbol, fetch);
	} catch {
		// server fetch failed — let the client query retry from scratch
	}
	try {
		initialFilings = await loadFilings(symbol, undefined, fetch);
	} catch {
		// server fetch failed — let the client query retry from scratch
	}
	return { symbol, initialSymbolNews, initialFilings };
};
