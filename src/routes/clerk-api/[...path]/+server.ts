import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';

/**
 * Same-origin Clerk FAPI proxy (preview deployments).
 *
 * Production ClerkJS talks to clerk.valphasignet.xyz directly. Preview
 * deployments can't: their origin isn't a registered app domain, and routing
 * through the Worker's cross-origin /clerk-api proxy loses FAPI cookies —
 * `Set-Cookie: __client; Domain=clerk.valphasignet.xyz` is rejected by the
 * browser when it arrives from a *.workers.dev response, so sign-in
 * continuations 401.
 *
 * This route keeps the browser conversation same-origin: preview URL → here →
 * Worker /clerk-api (which adds KV caching + the FAPI upstream hop). Set-Cookie
 * Domain attributes are stripped so __client / __client_uat become host-only
 * cookies on the preview domain — exactly Clerk's documented proxy semantics.
 *
 * Enabled by PUBLIC_CLERK_PROXY_URL="/clerk-api" (Preview scope on Vercel).
 */
const UPSTREAM_TIMEOUT_MS = 15_000;

function workerBase(): string {
	const base = env.WORKER_URL || env.VITE_WORKER_URL || '';
	return base.replace(/\/+$/, '');
}

/** Remove `Domain=...;` so a cookie becomes host-only for this origin. */
function stripDomain(setCookie: string): string {
	return setCookie
		.split(/;\s*/)
		.filter((part) => !/^domain=/i.test(part))
		.join('; ');
}

const passthrough = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;

export const GET: RequestHandler = (e) => proxy(e);
export const POST: RequestHandler = (e) => proxy(e);
export const PUT: RequestHandler = (e) => proxy(e);
export const PATCH: RequestHandler = (e) => proxy(e);
export const DELETE: RequestHandler = (e) => proxy(e);
export const HEAD: RequestHandler = (e) => proxy(e);
export const OPTIONS: RequestHandler = (e) => proxy(e);

async function proxy({ request, url, params }: Parameters<RequestHandler>[0]): Promise<Response> {
	const base = workerBase();
	if (!base) return Response.json({ error: 'gateway not configured' }, { status: 502 });

	// SvelteKit 2 rest params are strings (not arrays).
	const rawPath = params.path ?? '';
	const path = Array.isArray(rawPath) ? rawPath.join('/') : String(rawPath);
	const target = `${base}/clerk-api/${path}${url.search}`;

	const headers = new Headers();
	for (const [k, v] of request.headers) {
		const lk = k.toLowerCase();
		if (
			lk === 'host' ||
			lk === 'cf-connecting-ip' ||
			lk === 'cf-ray' ||
			lk === 'cf-worker' ||
			lk.startsWith('x-forwarded-') ||
			lk === 'x-real-ip' ||
			lk === 'x-vercel-id' ||
			lk === 'x-vercel-forwarded-for'
		)
			continue;
		headers.set(k, v);
	}

	const method = request.method.toUpperCase();
	const hasBody = method !== 'GET' && method !== 'HEAD';
	let body: ArrayBuffer | undefined;
	if (hasBody && passthrough.includes(method as (typeof passthrough)[number])) {
		body = await request.arrayBuffer();
	}

	// Force identity: undici doesn't decode every upstream encoding (br), and
	// we strip content-encoding below — compressed bytes without the header
	// would reach the browser as garbage (breaks <script> execution).
	headers.set('accept-encoding', 'identity');

	let upstream: Response;
	try {
		upstream = await fetch(target, {
			method,
			headers,
			body,
			redirect: 'manual',
			signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
		});
	} catch {
		return Response.json({ error: 'clerk proxy unreachable' }, { status: 502 });
	}

	const respHeaders = new Headers();
	for (const [k, v] of upstream.headers) {
		const lk = k.toLowerCase();
		if (lk === 'set-cookie' || lk === 'transfer-encoding' || lk === 'content-encoding') continue;
		respHeaders.set(k, v);
	}
	// Rewrite relative FAPI redirects onto this same-origin proxy path.
	const loc = upstream.headers.get('location');
	if (loc && loc.startsWith('/clerk-api')) {
		respHeaders.set('location', loc);
	} else if (loc && loc.startsWith('/v1/')) {
		respHeaders.set('location', `/clerk-api${loc}`);
	}

	const respBody = method === 'HEAD' ? null : await upstream.arrayBuffer();
	const out = new Response(respBody, { status: upstream.status, headers: respHeaders });
	for (const sc of upstream.headers.getSetCookie?.() ?? []) {
		out.headers.append('set-cookie', stripDomain(sc));
	}
	return out;
}
