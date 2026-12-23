/**
 * Auth accepts two bearer modes:
 *   1. `Authorization: Bearer <INTERNAL_API_SECRET>` → internal caller (BFF / cron)
 *   2. `Authorization: Bearer <clerk-jwt>`           → a Clerk-authenticated user
 *
 * Clerk JWTs are verified locally: RS256 signature against the cached JWKS
 * (fetched via Workers `fetch`, cached in the Cache API for 1h) + `exp` + `azp`
 * (authorized party / origin pin). No per-request Clerk API call, so end-user
 * auth is ~1ms after the first cold JWKS fetch.
 */
import type { AuthContext, Env } from './env';
import { cacheGet, cachePut } from './cache';
import { verifyAppToken } from './lib/app-token';
import * as Sentry from '@sentry/cloudflare';

const JWKS_CACHE_KEY = 'clerk/jwks';
const JWKS_TTL_SECS = 3600;
const CLOCK_SKEW_MS = 5_000;

interface ClerkClaims {
	sub: string;
	azp?: string;
	exp?: number;
}

interface Jwk {
	kid?: string;
	kty: string;
	n: string;
	e: string;
	alg?: string;
}

interface JwkSet {
	keys: Jwk[];
}

/** Base64url decode to a byte array (handles missing padding). */
function b64urlDecode(s: string): Uint8Array {
	s = s.replace(/-/g, '+').replace(/_/g, '/');
	while (s.length % 4) s += '=';
	const bin = atob(s);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

function parseJwt(token: string): {
	header: { kid?: string; alg?: string };
	payload: ClerkClaims;
	signature: Uint8Array;
	signingInput: Uint8Array;
} | null {
	const parts = token.split('.');
	if (parts.length !== 3) return null;
	let header: { kid?: string; alg?: string };
	let payload: ClerkClaims;
	try {
		header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
		payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
	} catch {
		return null;
	}
	const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
	return { header, payload, signature: b64urlDecode(parts[2]), signingInput };
}

/**
 * Fetch the JWKS (cache-first: L1 Cache API → L2 KV → Clerk upstream, 1h TTL).
 * The KV tier is cross-colo: a cold colo's Cache API misses, but KV is global,
 * so the first Clerk-JWT verify in any region rarely hits Clerk. Pass
 * `force=true` to skip BOTH caches (unknown `kid` — Clerk may have rotated)
 * and overwrite them with the fresh set.
 */
async function getJwks(env: Env, force = false): Promise<JwkSet | null> {
	if (!force) {
		const cached = await cacheGet<JwkSet>(JWKS_CACHE_KEY);
		if (cached && Array.isArray(cached.keys)) return cached;
		const kv = await env.CLERK_CACHE.get<JwkSet>(JWKS_CACHE_KEY, 'json').catch(() => null);
		if (kv && Array.isArray(kv.keys)) {
			// Backfill L1 so this colo's subsequent verifies stay on the fast path.
			await cachePut(JWKS_CACHE_KEY, kv, JWKS_TTL_SECS);
			return kv;
		}
	}
	try {
		const res = await fetch(env.CLERK_JWKS_URL, {
			cf: { cacheTtl: JWKS_TTL_SECS },
			signal: AbortSignal.timeout(5_000)
		});
		if (!res.ok) return null;
		const set = (await res.json()) as JwkSet;
		await cachePut(JWKS_CACHE_KEY, set, JWKS_TTL_SECS);
		await env.CLERK_CACHE.put(JWKS_CACHE_KEY, JSON.stringify(set), {
			expirationTtl: JWKS_TTL_SECS
		}).catch(() => {});
		return set;
	} catch (e) {
		// Was fully silent: a Clerk/JWKS outage presented as mass user-facing
		// 403s with zero server-side signal. The next call retries the fetch
		// (both cache tiers hold only successes), so this is recoverable.
		console.error('[auth] JWKS fetch failed:', e instanceof Error ? e.message : e);
		Sentry.captureMessage('JWKS fetch failed — Clerk JWT verification degraded', 'warning');
		return null;
	}
}

/**
 * Verify a Clerk session JWT. On an unknown `kid` the JWKS is refreshed once
 * (Clerk may have rotated) and the lookup retried before giving up. Uses the
 * same local verification path as the request middleware.
 */
export async function verifyClerkJwt(token: string, env: Env): Promise<ClerkClaims | null> {
	const parsed = parseJwt(token);
	if (!parsed) return null;
	if (parsed.header.alg !== 'RS256') return null;

	const { header, payload, signature, signingInput } = parsed;

	// `exp` is mandatory; reject already-expired tokens (with 5s clock-skew
	// tolerance to bridge the gap between JWT expiry and ClerkJS refresh).
	if (typeof payload.exp !== 'number') return null;
	if (payload.exp * 1000 + CLOCK_SKEW_MS < Date.now()) return null;

	let refreshed = false;
	for (;;) {
		const set = await getJwks(env, refreshed);
		if (!set) return null;

		const jwk = set.keys.find((k) => k.kid === header.kid) ?? (header.kid ? undefined : set.keys[0]);
		if (!jwk) {
			if (refreshed) return null;
			refreshed = true;
			continue;
		}

		try {
			const key = await crypto.subtle.importKey(
				'jwk',
				{ kty: 'RSA', n: jwk.n, e: jwk.e, ext: true } as JsonWebKey,
				{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
				false,
				['verify']
			);
			const ok = await crypto.subtle.verify(
				'RSASSA-PKCS1-v1_5',
				key,
				signature as unknown as BufferSource,
				signingInput as unknown as BufferSource
			);
			if (!ok) return null;
		} catch {
			return null;
		}

		// `azp` origin pin (authorized party) when configured. Normalize www.
		// so that https://valphasignet.xyz and https://www.valphasignet.xyz are
		// treated as equivalent (the production domain redirects to www).
		// Vercel preview deployments (valphasignet-<hash>-<team>.vercel.app)
		// are also accepted: Clerk's instance allowed-origins controls which
		// preview URLs can mint a session at all, and per-userId scoping
		// confines any minted app token to its owner's data.
		if (env.CLERK_AUTHORIZED_PARTY) {
			const norm = (u: string) => u.replace('://www.', '://');
			const azp = norm(payload.azp ?? '');
			const isProjectPreview = /^https:\/\/valphasignet-[a-z0-9]+-[a-z0-9-]+\.vercel\.app$/i.test(azp);
			if (azp !== norm(env.CLERK_AUTHORIZED_PARTY) && !isProjectPreview) return null;
		}
		return payload;
	}
}

/** Constant-time string compare — avoids timing leaks when checking the
 * long-lived INTERNAL_API_SECRET on every authed call. Compares over the
 * longer length so a size mismatch still does uniform work. */
function timingSafeEqual(a: string, b: string): boolean {
	const enc = new TextEncoder();
	const ba = enc.encode(a);
	const bb = enc.encode(b);
	const n = Math.max(ba.length, bb.length);
	let diff = ba.length ^ bb.length;
	for (let i = 0; i < n; i++) {
		const x = i < ba.length ? ba[i] : 0;
		const y = i < bb.length ? bb[i] : 0;
		diff |= x ^ y;
	}
	return diff === 0;
}

/**
 * Resolve an `Authorization` header to an auth context: internal secret OR a
 * verified Clerk JWT. `null` means the caller presented no valid credential
 * (401 Unauthorized).
 */
export async function resolveAuth(
	authorization: string | undefined | null,
	env: Env
): Promise<AuthContext | null> {
	if (!authorization) return null;
	const m = /^Bearer\s+(.+)$/i.exec(authorization);
	if (!m) return null;
	const token = m[1].trim();

	// 1. Internal secret (BFF / cron callers)
	if (env.INTERNAL_API_SECRET && timingSafeEqual(token, env.INTERNAL_API_SECRET)) {
		return { kind: 'internal' };
	}

	// 2. App token (fast HMAC check — no JWKS, no RSA)
	if (token.startsWith('vat_')) {
		const userId = await verifyAppToken(env, token);
		if (userId) return { kind: 'clerk', sub: userId };
		return null;
	}

	// 3. Clerk JWT (fallback — RSA signature + JWKS verification)
	const claims = await verifyClerkJwt(token, env);
	if (claims) return { kind: 'clerk', sub: claims.sub };
	return null;
}
