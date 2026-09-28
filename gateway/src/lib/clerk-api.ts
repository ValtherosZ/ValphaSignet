/**
 * Shared Clerk Backend API client (api.clerk.com) — the ONE place the
 * Worker talks to Clerk's management API.
 *
 * Previously three raw fetch sites each carried their own timeout/cache
 * rules (user-data.ts 3s no-negative-cache, email-push.ts 10s per-run,
 * BFF subscription 3s + negative cache). Unifying here gives every caller:
 *   - one timeout budget (3s — a slow Clerk must never stall a request that
 *     only wants a best-effort email),
 *   - a per-isolate in-memory cache with 1h positive TTL,
 *   - a 60s NEGATIVE cache (failure or no-email) so a Clerk outage doesn't
 *     add a 3s timeout to every read (the gap the BFF side already had).
 *
 * PDPA: never log the userId in full (slice(0,10) at most).
 */
import type { Env } from '../env';

const CLERK_API_BASE = 'https://api.clerk.com/v1/users';
const TIMEOUT_MS = 3_000;
const EMAIL_TTL_MS = 60 * 60 * 1000;
const NEGATIVE_TTL_MS = 60 * 1000;

interface EmailCacheEntry {
	email: string | null;
	expiresAt: number;
	/** true when the entry records a FAILURE (short TTL, retried sooner). */
	negative: boolean;
}

const emailCache = new Map<string, EmailCacheEntry>();

interface ClerkUserWire {
	primary_email_address_id?: string | null;
	email_addresses?: { id: string; email_address: string }[];
}

/**
 * Primary email for a Clerk user, or null (no email / lookup failed /
 * no secret configured). Cached 1h on success, 60s on failure.
 */
export async function clerkUserEmail(env: Env, userId: string): Promise<string | null> {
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
		emailCache.set(userId, { email, expiresAt: Date.now() + EMAIL_TTL_MS, negative: false });
		return email;
	} catch {
		// Negative-cache (keep serving any stale value meanwhile): a Clerk
		// hiccup must not add a 3s timeout to every read, nor hammer Clerk.
		emailCache.set(userId, {
			email: hit?.email ?? null,
			expiresAt: Date.now() + NEGATIVE_TTL_MS,
			negative: true
		});
		return hit?.email ?? null;
	}
}

/** Test hook — drop caches between unit runs. */
export function clearClerkApiCache(): void {
	emailCache.clear();
}
