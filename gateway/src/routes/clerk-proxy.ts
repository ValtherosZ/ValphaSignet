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
import * as Sentry from '@sentry/cloudflare';
import { cacheGet, cachePut } from '../cache';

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
	/**
	 * Set-Cookie headers captured from the upstream 2xx. Stored ONLY for the
	 * per-client `/v1/client` entry (keyed by the caller's own __client hash)
	 * — never for the global /v1/environment KV entry, where replaying one
	 * user's cookies to another would be a cross-user leak. On a cache HIT
	 * these are replayed so cookie rotation isn't lost for up to CLIENT_TTL.
	 */
	setCookies?: string[];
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

	// --- Determine cache layer + key (GET only) -------------------------
	// /v1/environment → KV (1h, global) — well above KV's 60s min TTL.
	// /v1/client      → Workers Cache API (5s) — KV's min TTL is 60s, which
	//                   would serve a logged-out client blob for ~60s.
	let kvKey: string | null = null;
	let l1Key: string | null = null;

	if (method === 'GET') {
		if (path === '/v1/environment') {
			kvKey = 'clerk:env';
		} else if (path === '/v1/client') {
			const clientCookie = getClientCookie(request.headers.get('cookie'));
			if (clientCookie) {
				const hash = await hashClientCookie(clientCookie);
				l1Key = `clerk/client:${hash}`;
			}
		}
	}

	// --- Cache read (KV for env, Cache API for client) ------------------
	const cacheHit = (entry: CacheEntry): Response => {
		const res = new Response(entry.body, {
			status: entry.status,
			headers: { 'content-type': entry.contentType, 'x-clerk-cache': 'HIT' }
		});
		// Replay captured Set-Cookie headers (per-client path only — see
		// CacheEntry.setCookies) so a HIT behaves like the MISS it stands in for.
		for (const sc of entry.setCookies ?? []) res.headers.append('set-cookie', sc);
		return res;
	};
	if (l1Key) {
		const cached = await cacheGet<CacheEntry>(l1Key);
		if (cached) return cacheHit(cached);
	} else if (kvKey) {
		const cached = await env.CLERK_CACHE.get(kvKey, 'json').catch(() => null) as CacheEntry | null;
		if (cached) return cacheHit(cached);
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
	} catch (e) {
		// Upstream Clerk FAPI unreachable / timed out. Was fully silent — a
		// Clerk outage showed up only as mystery 502s. Log + capture with
		// method/path context (path only, no query: FAPI queries can carry
		// sign-in tickets/tokens). Delivery flushes via withSentry's normal
		// response-completion on this fetch path.
		console.error('[clerk-proxy] upstream unreachable:', e instanceof Error ? e.message : e, path);
		Sentry.withScope((scope) => {
			scope.setTag('route', 'clerk-proxy');
			scope.setContext('upstream', { method, path });
			Sentry.captureException(e);
		});
		return Response.json({ error: 'Clerk FAPI unreachable' }, { status: 502 });
	}

	// --- Build response, forward Set-Cookie -----------------------------
	// NOTE: multiple Set-Cookie headers must survive as separate headers.
	// `headers.set('set-cookie', …)` would overwrite each successive value
	// (last-wins), silently dropping FAPI's `__client` cookie — which broke
	// sign-in continuations behind this proxy. Collect via getSetCookie()
	// and append them onto the outgoing Response instead.
	const respHeaders = new Headers();
	for (const [k, v] of upstream.headers) {
		const lk = k.toLowerCase();
		if (lk === 'transfer-encoding' || lk === 'content-encoding' || lk === 'set-cookie') continue;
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

	// --- Cache write (GET only, 2xx responses) --------------------------
	if (upstream.status >= 200 && upstream.status < 300 && (kvKey || l1Key)) {
		const getSC = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
		const entry: CacheEntry = {
			body,
			status: upstream.status,
			contentType: upstream.headers.get('content-type') ?? 'application/json',
			// Per-client path only — see CacheEntry.setCookies for why the
			// global environment entry must never carry cookies.
			...(l1Key ? { setCookies: getSC?.call(upstream.headers) ?? [] } : {})
		};
		if (l1Key) {
			await cachePut(l1Key, entry, CLIENT_TTL).catch(() => {});
		} else if (kvKey) {
			await env.CLERK_CACHE.put(kvKey, JSON.stringify(entry), { expirationTtl: ENV_TTL }).catch(() => {});
		}
	}

	const out = new Response(body, { status: upstream.status, headers: respHeaders });
	// getSetCookie exists in the Workers runtime but not in this
	// @cloudflare/workers-types revision — access defensively.
	const getSC = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
	for (const sc of getSC?.call(upstream.headers) ?? []) {
		out.headers.append('set-cookie', sc);
	}
	return out;
}
