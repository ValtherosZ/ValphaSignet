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

	// Rewrite Set-Cookie: strip domain attribute so cookies set on
	// www.valphasignet.xyz (proxy origin) instead of clerk.valphasignet.xyz
	// (cross-origin → browser would reject).
	const setCookies = (res.headers as any).getSetCookie?.() ?? [];
	if (setCookies.length > 0) {
		newHeaders.delete('set-cookie');
		for (const cookie of setCookies) {
			const rewritten = cookie.replace(/;\s*domain=[^;]*/gi, '');
			newHeaders.append('set-cookie', rewritten);
		}
	}

	// Rewrite Location header: replace clerk.valphasignet.xyz with /clerk-api
	// so browser redirects stay same-origin (Thai ISP can't resolve the domain).
	const location = newHeaders.get('location');
	if (location) {
		newHeaders.set('location', location.replaceAll(CLERK_ORIGIN, '/clerk-api'));
	}

	// Read the decompressed body
	let responseBody = await res.text();

	// Rewrite any clerk.valphasignet.xyz URLs in JSON responses
	// (OAuth callback URLs, redirect URLs, etc.)
	const contentType = newHeaders.get('content-type') || '';
	if (contentType.includes('application/json') || contentType.includes('text/html') || contentType.includes('javascript')) {
		responseBody = responseBody.replaceAll(CLERK_ORIGIN, '/clerk-api');
	}

	return new Response(responseBody, {
		status: res.status,
		headers: newHeaders
	});
}
