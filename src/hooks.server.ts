import { sequence } from '@sveltejs/kit/hooks';
import { withClerkHandler } from 'svelte-clerk/server';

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

export const handle = sequence(cors, withClerkHandler());
