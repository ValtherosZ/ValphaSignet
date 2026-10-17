import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { COOKIE_NAME, type LandingTheme } from '$lib/theme.svelte';

export const load: PageServerLoad = ({ locals, cookies, request }) => {
	if (locals.auth?.()?.userId) {
		throw redirect(307, '/dashboard');
	}
	// Android shell (capacitor.config.ts appendUserAgent): the marketing
	// landing has no purpose inside the app — send it straight to sign-in.
	// Browsers keep the landing page (it IS the marketing surface).
	if ((request.headers.get('user-agent') || '').includes('ValphaSignetApp')) {
		throw redirect(307, '/login');
	}
	// Cookie-resolved landing theme (dark/light toggle) — server load so the
	// first SSR byte renders the right class: no flash of wrong theme.
	const raw = cookies.get(COOKIE_NAME);
	const theme: LandingTheme = raw === 'light' ? 'light' : 'dark';
	return { theme };
};
