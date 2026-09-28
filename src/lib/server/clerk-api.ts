/**
 * Shared Clerk Backend API client (api.clerk.com) — the ONE place the BFF
 * talks to Clerk's management API with raw fetch. (svelte-clerk's
 * `clerkClient` remains fine for richer typed calls; this lib exists for
 * the hot, cacheable user-email lookup that used to live inline in
 * `api/subscription`.)
 *
 * Cache policy (mirrors the gateway's `gateway/src/lib/clerk-api.ts`):
 *   - per-instance in-memory cache, 1h positive TTL
 *   - 60s negative TTL (failure or no-email) so a Clerk outage doesn't add
 *     a 3s timeout to every read, nor hammer Clerk.
 */
import { env } from '$env/dynamic/private';

const CLERK_API_BASE = 'https://api.clerk.com/v1/users';
const TIMEOUT_MS = 3_000;
const EMAIL_TTL_MS = 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 60 * 1000;

interface EmailCacheEntry {
	email: string | null;
	expiresAt: number;
}

const emailCache = new Map<string, EmailCacheEntry>();

interface ClerkUserWire {
	primary_email_address_id?: string | null;
	email_addresses?: { id: string; email_address: string }[];
}

/** Primary email for a Clerk user, or null (no email / failure / no secret). */
export async function clerkUserEmail(userId: string): Promise<string | null> {
	if (!env.CLERK_SECRET_KEY) return null;
	const hit = emailCache.get(userId);
	if (hit && Date.now() < hit.expiresAt) return hit.email;
	try {
		const res = await fetch(`${CLERK_API_BASE}/${encodeURIComponent(userId)}`, {
			headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
		if (!res.ok) throw new Error(`clerk ${res.status}`);
		const user = (await res.json()) as ClerkUserWire;
		const email =
			user.email_addresses?.find((e) => e.id === user.primary_email_address_id)
				?.email_address ??
			user.email_addresses?.[0]?.email_address ??
			null;
		emailCache.set(userId, { email, expiresAt: Date.now() + EMAIL_TTL_MS });
		return email;
	} catch {
		emailCache.set(userId, {
			email: hit?.email ?? null,
			expiresAt: Date.now() + NEGATIVE_TTL_MS
		});
		return hit?.email ?? null;
	}
}
