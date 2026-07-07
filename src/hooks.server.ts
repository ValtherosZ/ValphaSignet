import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit';
import { withClerkHandler } from 'svelte-clerk/server';
import { LANGS, type Lang } from '$lib/i18n/translations';

const SUPPORTED = new Set<string>(LANGS);

/**
 * Detect the user's UI language from the `language` cookie, falling back
 * to the browser's Accept-Language header. The result lands on
 * `event.locals.lang` for downstream load functions and is used by the
 * root layout's SSR to pick the right dictionary before client hydration.
 */
const detectLanguage: Handle = async ({ event, resolve }) => {
	const cookie = event.cookies.get('language');
	let lang: Lang = 'en';
	if (cookie && SUPPORTED.has(cookie)) {
		lang = cookie as Lang;
	} else {
		const al = event.request.headers.get('accept-language') ?? '';
		// Accept-Language looks like "th-TH,th;q=0.9,en;q=0.8" — pull the
		// primary 2-letter tag and check membership.
		const primary = al.split(',')[0]?.trim().slice(0, 2).toLowerCase();
		if (primary && SUPPORTED.has(primary)) lang = primary as Lang;
	}
	event.locals.lang = lang;

	return resolve(event, {
		// Inject the right lang attribute on <html> for accessibility / SEO.
		transformPageChunk: ({ html }) => html.replace('<html lang="en">', `<html lang="${lang}">`)
	});
};

// Redirect any *.vercel.app deployment URL to the custom domain so users
// never see the raw Vercel deployment hostname in their address bar. Skips
// API routes (server-to-server calls must not redirect) and non-GET methods.
const redirectToCustomDomain: Handle = async ({ event, resolve }) => {
	const host = event.url.hostname;
	if (
		host.endsWith('.vercel.app') &&
		event.request.method === 'GET' &&
		!event.url.pathname.startsWith('/api/') &&
		!event.url.pathname.startsWith('/_/')
	) {
		const dest = `https://www.valphasignet.xyz${event.url.pathname}${event.url.search}`;
		return Response.redirect(dest, 307);
	}
	return resolve(event);
};

const cors: Handle = async ({ event, resolve }) => {
	if (event.request.method === 'OPTIONS' && event.url.pathname.startsWith('/api')) {
		return new Response(null, {
			status: 204,
			headers: {
				'Access-Control-Allow-Origin': '*',
				'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
				'Access-Control-Allow-Headers': 'Content-Type, x-clerk-user-id',
				'Access-Control-Max-Age': '86400',
			},
		});
	}

	const response = await resolve(event);

	if (event.url.pathname.startsWith('/api')) {
		response.headers.set('Access-Control-Allow-Origin', '*');
		response.headers.set('Access-Control-Allow-Headers', 'Content-Type, x-clerk-user-id');
		response.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
	}

	return response;
};

export const handle = sequence(redirectToCustomDomain, detectLanguage, cors, withClerkHandler());
