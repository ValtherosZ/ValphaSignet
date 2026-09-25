import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { marketNewsQueryOptions, loadMarketNews } from '$lib/queries/news';
import { withSsrTimeout } from '$lib/server/ssr-timeout';

export const load: PageServerLoad = async ({ fetch }) => {
	const queryClient = makeQueryClient();
	try {
		const opts = marketNewsQueryOptions(30);
		await queryClient.prefetchQuery({
			queryKey: opts.queryKey,
			queryFn: () => withSsrTimeout(loadMarketNews(30, fetch), 4_000, 'news-market-news'),
			staleTime: opts.staleTime
		});
	} catch {
		// server fetch failed — the client query will retry from scratch
	}
	return { queryClientState: dehydrate(queryClient) };
};
