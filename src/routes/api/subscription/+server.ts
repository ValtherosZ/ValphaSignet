import type { RequestHandler } from '@sveltejs/kit';
import { tierLimits } from '$shared/tiers';
import { env } from '$env/dynamic/private';

/** Clerk user email cache — per serverless instance, 1h TTL. */
const EMAIL_TTL_MS = 60 * 60 * 1000;
const emailCache = new Map<string, { email: string | null; ts: number }>();

async function clerkUserEmail(userId: string): Promise<string | null> {
	if (!env.CLERK_SECRET_KEY) return null;
	const hit = emailCache.get(userId);
	if (hit && Date.now() - hit.ts < EMAIL_TTL_MS) return hit.email;
	try {
		const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(userId)}`, {
			headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
			signal: AbortSignal.timeout(3000)
		});
		if (!res.ok) throw new Error(`clerk ${res.status}`);
		const user = (await res.json()) as {
			email_addresses?: { id: string; email_address: string }[];
			primary_email_address_id?: string | null;
		};
		const email =
			user.email_addresses?.find((e) => e.id === user.primary_email_address_id)?.email_address ??
			user.email_addresses?.[0]?.email_address ??
			null;
		emailCache.set(userId, { email, ts: Date.now() });
		return email;
	} catch {
		// Negative-cache briefly so a Clerk hiccup doesn't add latency to every read.
		emailCache.set(userId, { email: hit?.email ?? null, ts: Date.now() - EMAIL_TTL_MS + 60_000 });
		return hit?.email ?? null;
	}
}

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	// Keep user_profiles.email in sync with Clerk (best-effort; the column is
	// the only handle admin grants have — it used to be inserted as "" and
	// never updated, so email-keyed grants silently matched zero rows).
	const email = await clerkUserEmail(userId).catch(() => null);
	if (email) {
		const { syncProfileEmail } = await import('@/lib/db/user-profiles');
		await syncProfileEmail(userId, email).catch(() => {});
	}

	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	try {
		const status = await getSubscriptionStatus(userId);
		// Shared wire format: null = unlimited (same shape the gateway's
		// /subscription returns via the same module).
		return Response.json({
			status,
			limits: tierLimits(status)
		});
	} catch (e) {
		console.error('[api/subscription]', e);
		return Response.json({ error: JSON.stringify(e) }, { status: 500 });
	}
};
