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

const clerkHandler = withClerkHandler();

const signedOutAuth = {
	userId: null,
	sessionId: null,
	session: undefined,
	actor: null,
	orgId: null,
	orgRole: null,
	orgPermissions: [] as string[],
	organization: undefined,
	claims: {},
	token: null,
};

const conditionalClerk: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
	if (event.url.pathname.startsWith('/clerk-api')) {
		return resolve(event);
	}
	event.locals.auth = () => signedOutAuth as any;
	const response = await clerkHandler({ event, resolve });
	if (response.status === 307) {
		const location = response.headers.get('location') || '';
		if (location.includes('handshake')) {
			return resolve(event);
		}
	}
	return response;
};

export const handle = sequence(redirectToCustomDomain, cors, conditionalClerk);
