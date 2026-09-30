import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { getSubscriptionStatus } from '$lib/db/user-profiles';
import { withSsrTimeout } from '$lib/server/ssr-timeout';

export const load: LayoutServerLoad = async ({ locals }) => {
	const auth = locals.auth?.();
	if (!auth?.userId) {
		throw redirect(307, '/login');
	}
	// Plan tier for the header badge (Logo tagline slot). One select per FULL
	// page load only (client navigations reuse layout data); upgrade flow lands
	// via full reload (`/settings?upgraded=1`) so the badge flips immediately.
	// BOUNDED wait (same pattern as the analytics tier gate): a hung Supabase
	// socket must never hold every page's first paint hostage — fail-open to
	// 'free' after 1.5s and let the client re-sync later.
	const tier = await withSsrTimeout(getSubscriptionStatus(auth.userId), 1_500, 'layout-tier').catch(
		() => 'free'
	);
	return { userId: auth.userId, tier };
};
