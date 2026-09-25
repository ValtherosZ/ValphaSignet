import { env } from '$env/dynamic/private';
/**
 * Server-side app-token minting — mirrors `gateway/src/lib/app-token.ts`
 * byte-for-byte, so tokens issued here verify in the Worker (`resolveAuth` →
 * `verifyAppToken` → `{ kind: 'clerk', sub: userId }`).
 *
 * Why this exists: user-scoped Worker endpoints (`/watchlist`, `/notifications`)
 * reject the raw `INTERNAL_API_SECRET` — it resolves to `{ kind: 'internal' }`
 * with no userId. But the BFF has BOTH ingredients the signing needs
 * (`INTERNAL_API_SECRET` + the Clerk `userId` from `locals.auth`), so it can
 * mint a 15-min user-scoped token for one-time SSR prefetch calls. The
 * browser→Worker live path is untouched (still Clerk-JWT-direct, no cold
 * start); this only shifts the *first* read earlier (on hover → SSR).
 */
const TOKEN_TTL_SEC = 15 * 60;
const TOKEN_PREFIX = 'vat_';

function base64urlEncode(data: Uint8Array): string {
	let bin = '';
	for (const b of data) bin += String.fromCharCode(b);
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * HKDF key separation — MUST mirror `gateway/src/lib/app-token.ts` exactly
 * (same salt + info + length), or minted tokens fail gateway verification.
 * INTERNAL_API_SECRET travels as a bearer credential, so the token HMAC uses
 * a derived purpose-bound subkey instead of the secret itself.
 */
const HKDF_INFO = 'valphasignet/app-token-hmac/v1';

// Per-isolate derived-key cache (mirrors gateway/src/lib/app-token.ts —
// keyed by usage: a sign-only CryptoKey would make any future verify call
// throw, so the slots must never alias).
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

/**
 * Issue a 15-min app token for the given userId. Returns `null` when the
 * `INTERNAL_API_SECRET` isn't configured (caller degrades to no-prefetch — the
 * client query retries from scratch post-hydration).
 */
export async function issueAppToken(userId: string): Promise<string | null> {
	const secret = env.INTERNAL_API_SECRET;
	if (!secret) return null;
	const payload = {
		sub: userId,
		exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC
	};
	const payloadB64 = base64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
	const signature = await hmacSign(secret, payloadB64);
	return TOKEN_PREFIX + payloadB64 + '.' + signature;
}
