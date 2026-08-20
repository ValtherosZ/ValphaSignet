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
const DEVICE_TOKEN_TTL_SEC = 90 * 24 * 60 * 60; // 90 days — mobile app sign-in
const TOKEN_PREFIX = 'vat_';

function base64urlEncode(data: Uint8Array): string {
	let bin = '';
	for (const b of data) bin += String.fromCharCode(b);
	return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmacSign(secret: string, data: string): Promise<string> {
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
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

/**
 * Issue a 90-day app token for the mobile app (Settings → Connect mobile).
 * Same wire format as `issueAppToken` — the gateway's `verifyAppToken` accepts
 * it unchanged (it only checks HMAC + `exp`), so the app gets user-scoped
 * access to `/assets`, `/watchlist`, `/subscription`, … without Clerk-js on
 * Lynx. Users revoke by regenerating (new token) or we rotate
 * INTERNAL_API_SECRET (kills ALL app tokens incl. 15-min ones).
 */
export async function issueDeviceToken(userId: string): Promise<string | null> {
	const secret = env.INTERNAL_API_SECRET;
	if (!secret) return null;
	const payload = {
		sub: userId,
		exp: Math.floor(Date.now() / 1000) + DEVICE_TOKEN_TTL_SEC
	};
	const payloadB64 = base64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
	const signature = await hmacSign(secret, payloadB64);
	return TOKEN_PREFIX + payloadB64 + '.' + signature;
}
