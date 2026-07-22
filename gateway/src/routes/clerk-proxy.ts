/**
 * Clerk FAPI caching proxy — reduces browser→Clerk round trips by caching
 * GET responses in KV. POST/PUT/DELETE are always proxied (mutations).
 *
 * Cache strategy:
 *   GET /v1/environment  → KV key "clerk:env", TTL 1h (global, same for all users)
 *   GET /v1/client       → KV key "clerk:client:{sha256(__client)}", TTL 5s
 *   Everything else      → passthrough (no cache)
 *
 * The proxy forwards cookies, body, and query params to the Clerk FAPI and
 * passes Set-Cookie headers back so the browser's __client cookie stays fresh.
 */
import type { Env } from '../env';

/** Derive the Clerk FAPI origin from the JWKS URL. */
function clerkFapiBase(env: Env): string {
	return env.CLERK_JWKS_URL.replace('/.well-known/jwks.json', '');
}

/** SHA-256 hex hash of the __client cookie — safe to use as a KV key. */
async function hashClientCookie(cookie: string): Promise<string> {
	const data = new TextEncoder().encode(cookie);
	const hash = await crypto.subtle.digest('SHA-256', data);
	return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Extract __client cookie value from a Cookie header. */
function getClientCookie(cookieHeader: string | null): string | null {
	if (!cookieHeader) return null;
	for (const part of cookieHeader.split(';')) {
		const [k, ...v] = part.trim().split('=');
		if (k === '__client') return v.join('=');
	}
	return null;
}

interface CacheEntry {
	body: string;
	status: number;
	contentType: string;
}

const ENV_TTL = 3600;
const CLIENT_TTL = 5;
/** Bound upstream Clerk FAPI calls so a stalled connection never hangs the
 *  proxy (and the browser) for Cloudflare's ~30s subrequest limit. */
const UPSTREAM_TIMEOUT_MS = 8_000;

export async function handleClerkProxy(env: Env, url: URL, request: Request): Promise<Response> {
	const fapiBase = clerkFapiBase(env);
	const path = url.pathname.replace(/^\/clerk-api/, '');
	const targetUrl = `${fapiBase}${path}${url.search}`;
	const method = request.method;

	// --- Determine cache key + TTL (GET only) ---------------------------
	let cacheKey: string | null = null;
	let cacheTtl = 0;

	if (method === 'GET') {
		if (path === '/v1/environment') {
			cacheKey = 'clerk:env';
			cacheTtl = ENV_TTL;
		} else if (path === '/v1/client') {
			const clientCookie = getClientCookie(request.headers.get('cookie'));
			if (clientCookie) {
				const hash = await hashClientCookie(clientCookie);
				cacheKey = `clerk:client:${hash}`;
				cacheTtl = CLIENT_TTL;
			}
		}
	}

	// --- KV cache read --------------------------------------------------
	if (cacheKey) {
		const cached = await env.CLERK_CACHE.get(cacheKey, 'json').catch(() => null) as CacheEntry | null;
		if (cached) {
			return new Response(cached.body, {
				status: cached.status,
				headers: {
					'content-type': cached.contentType,
					'x-clerk-cache': 'HIT'
				}
			});
		}
	}

	// --- Proxy to Clerk FAPI --------------------------------------------
	const proxyHeaders = new Headers();
	for (const [k, v] of request.headers) {
		const lk = k.toLowerCase();
		if (lk === 'host' || lk === 'cf-connecting-ip' || lk === 'cf-ray' || lk === 'cf-worker') continue;
		proxyHeaders.set(k, v);
	}
	proxyHeaders.set('host', new URL(fapiBase).host);

	const proxyBody = method !== 'GET' && method !== 'HEAD' ? await request.arrayBuffer() : undefined;

	// Follow redirects for non-API paths (JS files, assets) so version
	// redirects like /npm/@clerk/clerk-js@6 → @6.25.3 are resolved internally.
	// Keep manual for /v1/ API calls so ClerkJS sees handshake redirects.
	const shouldFollowRedirects = !path.startsWith('/v1/');

	let upstream: Response;
	try {
		upstream = await fetch(targetUrl, {
			method,
			headers: proxyHeaders,
			body: proxyBody,
			redirect: shouldFollowRedirects ? 'follow' : 'manual',
			signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
		});
	} catch {
		return Response.json({ error: 'Clerk FAPI unreachable' }, { status: 502 });
	}

	// --- Build response, forward Set-Cookie -----------------------------
	const respHeaders = new Headers();
	for (const [k, v] of upstream.headers) {
		const lk = k.toLowerCase();
		if (lk === 'transfer-encoding' || lk === 'content-encoding') continue;
		respHeaders.set(k, v);
	}
	respHeaders.set('x-clerk-cache', 'MISS');

	// Forward 3xx redirects with rewritten Location (only for /v1/ API paths
	// where redirects are manual — ClerkJS handles these client-side).
	if (!shouldFollowRedirects && upstream.status >= 300 && upstream.status < 400) {
		const loc = upstream.headers.get('location');
		if (loc && loc.startsWith('/')) {
			respHeaders.set('location', `/clerk-api${loc}`);
		}
	}

	const body = await upstream.text();

	// --- KV cache write (GET only, 2xx responses) -----------------------
	if (cacheKey && upstream.status >= 200 && upstream.status < 300) {
		const entry: CacheEntry = {
			body,
			status: upstream.status,
			contentType: upstream.headers.get('content-type') ?? 'application/json'
		};
		await env.CLERK_CACHE.put(cacheKey, JSON.stringify(entry), { expirationTtl: cacheTtl }).catch(() => {});
	}

	return new Response(body, { status: upstream.status, headers: respHeaders });
}
