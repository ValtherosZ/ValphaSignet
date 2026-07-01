import type { PageServerLoad } from './$types';
import { dehydrate } from '@tanstack/svelte-query';
import { makeQueryClient } from '$lib/queries/query-client';
import { marketNewsQueryOptions, loadMarketNews } from '$lib/queries/news';

export const load: PageServerLoad = async ({ fetch }) => {
	const queryClient = makeQueryClient();
	try {
		const opts = marketNewsQueryOptions(30);
		await queryClient.prefetchQuery({
			queryKey: opts.queryKey,
			queryFn: () => loadMarketNews(30, fetch),
			staleTime: opts.staleTime
		});
	} catch {
		// server fetch failed — the client query will retry from scratch
	}
	return { queryClientState: dehydrate(queryClient) };
};
