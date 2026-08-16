import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { COOKIE_NAME, type LandingTheme } from '$lib/theme.svelte';

export const load: PageServerLoad = ({ locals, cookies }) => {
	if (locals.auth?.()?.userId) {
		throw redirect(307, '/dashboard');
	}
	// Cookie-resolved landing theme (dark/light toggle) — server load so the
	// first SSR byte renders the right class: no flash of wrong theme.
	const raw = cookies.get(COOKIE_NAME);
	const theme: LandingTheme = raw === 'light' ? 'light' : 'dark';
	return { theme };
};
