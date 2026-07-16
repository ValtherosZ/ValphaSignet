import type { RequestHandler } from '@sveltejs/kit';

const CLERK_ORIGIN = 'https://clerk.valphasignet.xyz';

/**
 * Same-origin reverse proxy for Clerk Frontend API.
 *
 * Browsers that can't resolve clerk.valphasignet.xyz (Thai ISP DNS) use
 * this same-origin proxy instead. Vercel's servers CAN resolve the domain,
 * so the proxy works server-side. Cookies stay on www.valphasignet.xyz.
 */
export const GET: RequestHandler = async ({ url, request }) => {
	return proxy(url, request);
};

export const POST: RequestHandler = async ({ url, request }) => {
	return proxy(url, request);
};

export const PUT: RequestHandler = async ({ url, request }) => {
	return proxy(url, request);
};

export const PATCH: RequestHandler = async ({ url, request }) => {
	return proxy(url, request);
};

export const DELETE: RequestHandler = async ({ url, request }) => {
	return proxy(url, request);
};

export const OPTIONS: RequestHandler = async ({ url, request }) => {
	return proxy(url, request);
};

async function proxy(url: URL, request: Request): Promise<Response> {
	const path = url.pathname.replace(/^\/clerk-api\/?/, '');
	const clerkUrl = `${CLERK_ORIGIN}/${path}${url.search}`;

	const headers = new Headers(request.headers);
	headers.delete('host');

	const body = request.method !== 'GET' && request.method !== 'HEAD'
		? await request.blob()
		: undefined;

	const res = await fetch(clerkUrl, {
		method: request.method,
		headers,
		body
	});

	// Clone headers but strip compression/length — fetch() auto-decompresses
	// so Content-Encoding and Content-Length would be wrong.
	const newHeaders = new Headers(res.headers);
	newHeaders.delete('content-encoding');
	newHeaders.delete('content-length');
	newHeaders.delete('set-cookie');

	// Read the decompressed body and let SvelteKit set correct headers
	const responseBody = await res.text();

	return new Response(responseBody, {
		status: res.status,
		headers: newHeaders
	});
}
