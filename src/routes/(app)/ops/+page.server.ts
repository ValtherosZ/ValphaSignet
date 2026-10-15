import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { env } from '$env/dynamic/private';

/**
 * /ops gate — admin-only dashboard. Non-admins get a 404 (the page's
 * existence is not disclosed); the API route enforces the same list.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const auth = locals.auth?.();
	if (!auth?.userId) throw error(404, 'Not found');
	const admins = (env.ADMIN_USER_IDS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	if (!admins.includes(auth.userId)) throw error(404, 'Not found');
	return {};
};
