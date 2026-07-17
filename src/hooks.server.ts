import { sequence } from '@sveltejs/kit/hooks';
import { withClerkHandler } from 'svelte-clerk/server';

// Redirect any *.vercel.app deployment URL to the custom domain so users
// never see the raw Vercel deployment hostname in their address bar. Skips
// API routes (server-to-server calls must not redirect) and non-GET methods.
const redirectToCustomDomain: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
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

const cors: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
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

/**
 * Wraps withClerkHandler so that /clerk-api/* routes fall through to the
 * SvelteKit +server.ts handler (which proxies to the Worker with KV cache).
 * Without this, withClerkHandler would intercept those routes and proxy
 * directly to Clerk FAPI, bypassing the KV cache and causing conflicts.
 */
const clerkHandler = withClerkHandler();
const skipClerkProxyRoutes: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
	if (event.url.pathname.startsWith('/clerk-api')) {
		return resolve(event);
	}
	return clerkHandler({ event, resolve });
};

export const handle = sequence(redirectToCustomDomain, cors, skipClerkProxyRoutes);
