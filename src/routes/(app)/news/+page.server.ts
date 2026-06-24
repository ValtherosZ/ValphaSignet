import type { PageServerLoad } from './$types';
import { loadMarketNews } from '$lib/queries/news';
import type { UnifiedNewsItem } from '$lib/api/news';

export const load: PageServerLoad = async ({ fetch }) => {
	let initialMarketNews: UnifiedNewsItem[] | undefined;
	try {
		initialMarketNews = await loadMarketNews(30, fetch);
	} catch {
		// server fetch failed — let the client query retry from scratch
	}
	return { initialMarketNews };
};
