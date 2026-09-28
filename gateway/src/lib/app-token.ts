/**
 * Stateless HMAC app-token system.
 *
 * Wraps Clerk's short-lived JWT (60s) into a longer-lived app token (15 min).
 * The app token is signed with INTERNAL_API_SECRET — verification is a pure
 * HMAC compare (~0ms), no JWKS fetch or RSA verify needed.
 *
 * Flow:
 *   1. Client sends Clerk JWT to POST /auth/token
 *   2. Worker verifies Clerk JWT (existing verifyClerkJwt)
 *   3. Worker issues app token: base64(payload) + "." + hmacSHA256(payload)
 *   4. Client uses app token for all subsequent Worker requests
 *   5. Worker's resolveAuth tries app token first (fast), falls back to Clerk JWT
 */
import type { Env } from '../env';

const TOKEN_TTL_SEC = 15 * 60; // 15 minutes
const TOKEN_PREFIX = 'vat_'; // distinguishes from Clerk JWTs

interface TokenPayload {
	sub: string;
	exp: number;
}

function base64urlEncode(data: Uint8Array): string {
	let bin = '';
	for (const b of data) bin += String.fromCharCode(b);
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlDecode(s: string): Uint8Array {
	s = s.replace(/-/g, '+').replace(/_/g, '/');
	while (s.length % 4) s += '=';
	const bin = atob(s);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

/**
 * HKDF key separation: INTERNAL_API_SECRET is transmitted as a bearer
 * credential on every BFF call, so it must never ALSO be the raw app-token
 * HMAC key — a leak of one secret would otherwise enable forging `vat_`
 * tokens for ANY userId. Minting (src/lib/server/app-token.ts, byte-mirrored)
 * and verification derive this purpose-bound subkey with identical inputs.
 * Bumping HKDF_INFO invalidates all outstanding tokens (they re-mint within
 * 15 min; the BFF degrades to client-side Clerk-JWT calls in the interim).
 */
const HKDF_INFO = 'valphasignet/app-token-hmac/v1';

// Per-isolate derived-key cache. HKDF runs on EVERY verify otherwise — measured
// waste on every authed Worker request. Env is immutable for an isolate's
// lifetime, so caching by secret is rotation-safe (new deploy → new isolates).
const keyCache = new Map<'sign' | 'verify', { secret: string; key: CryptoKey }>();

async function importTokenHmacKey(secret: string, usage: 'sign' | 'verify'): Promise<CryptoKey> {
	const hit = keyCache.get(usage);
	if (hit && hit.secret === secret) return hit.key;
	const enc = new TextEncoder();
	const baseKey = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveBits']);
	const derived = await crypto.subtle.deriveBits(
		{ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('valphasignet'), info: enc.encode(HKDF_INFO) },
		baseKey,
		256
	);
	const key = await crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
	keyCache.set(usage, { secret, key });
	return key;
}

async function hmacSign(secret: string, data: string): Promise<string> {
	const key = await importTokenHmacKey(secret, 'sign');
	const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
	return base64urlEncode(new Uint8Array(sig));
}

async function hmacVerify(secret: string, data: string, signature: string): Promise<boolean> {
	// Constant-time verification via WebCrypto — avoids the timing leak of a
	// plain `===` string compare on an auth signature.
	try {
		const key = await importTokenHmacKey(secret, 'verify');
		return crypto.subtle.verify('HMAC', key, base64urlDecode(signature), new TextEncoder().encode(data));
	} catch {
		return false;
	}
}

/** Issue a 15-min app token for the given userId. */
export async function issueAppToken(env: Env, userId: string): Promise<{ token: string; expiresAt: number }> {
	const payload: TokenPayload = {
		sub: userId,
		exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC
	};
	const payloadJson = JSON.stringify(payload);
	const payloadB64 = base64urlEncode(new TextEncoder().encode(payloadJson));
	const signature = await hmacSign(env.INTERNAL_API_SECRET, payloadB64);
	return {
		token: TOKEN_PREFIX + payloadB64 + '.' + signature,
		expiresAt: payload.exp * 1000
	};
}

/** Verify an app token. Returns userId if valid + not expired, null otherwise. */
export async function verifyAppToken(env: Env, token: string): Promise<string | null> {
	if (!token.startsWith(TOKEN_PREFIX)) return null;
	const body = token.slice(TOKEN_PREFIX.length);
	const parts = body.split('.');
	if (parts.length !== 2) return null;

	const [payloadB64, signature] = parts;
	const valid = await hmacVerify(env.INTERNAL_API_SECRET, payloadB64, signature);
	if (!valid) return null;

	try {
		const payloadJson = new TextDecoder().decode(base64urlDecode(payloadB64));
		const payload = JSON.parse(payloadJson) as TokenPayload;
		// 5s clock-skew grace — mirrors auth.ts CLOCK_SKEW_MS for Clerk JWTs:
		// a token minted on a machine whose clock runs a hair behind used to
		// fail verification for its first seconds.
		if (typeof payload.exp !== 'number' || payload.exp * 1000 + 5_000 < Date.now()) return null;
		if (typeof payload.sub !== 'string' || !payload.sub) return null;
		return payload.sub;
	} catch {
		return null;
	}
}
