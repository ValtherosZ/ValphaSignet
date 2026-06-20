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
		console.error(`[clerk-user] lookup failed for ${userId}:`, e?.message || e);
		return null;
	}
}
