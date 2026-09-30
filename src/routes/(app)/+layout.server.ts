import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';
import { getSubscriptionStatus } from '$lib/db/user-profiles';

export const load: LayoutServerLoad = async ({ locals }) => {
	const auth = locals.auth?.();
	if (!auth?.userId) {
		throw redirect(307, '/login');
	}
	// Plan tier for the header badge (Logo tagline slot). One select per FULL
	// page load only (client navigations reuse layout data); upgrade flow lands
	// via full reload (`/settings?upgraded=1`) so the badge flips immediately.
	// Fail-open to 'free' — a DB stall must never block the shell.
	const tier = await getSubscriptionStatus(auth.userId).catch(() => 'free');
	return { userId: auth.userId, tier };
};
