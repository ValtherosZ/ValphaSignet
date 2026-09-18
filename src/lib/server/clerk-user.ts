import { clerkClient } from 'svelte-clerk/server';

/** Resolve a Clerk user's primary email address, or null if unavailable. */
export async function getUserEmail(userId: string): Promise<string | null> {
	try {
		const user = await clerkClient.users.getUser(userId);
		const primary =
			user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId) ||
			user.emailAddresses[0];
		return primary?.emailAddress || null;
	} catch (e: any) {
		// Mask the id in logs (PDPA log hygiene).
		console.error(`[clerk-user] lookup failed for ${userId.slice(0, 10)}…:`, e?.message || e);
		return null;
	}
}
