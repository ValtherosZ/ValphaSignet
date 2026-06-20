import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	const auth = locals.auth?.();
	if (!auth?.userId) {
		throw redirect(307, '/login');
	}
	return { userId: auth.userId };
};
