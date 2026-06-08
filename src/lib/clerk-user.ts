import { createClerkClient } from "@clerk/backend"

const secretKey = process.env.CLERK_SECRET_KEY || ""

let client: ReturnType<typeof createClerkClient> | null = null

function getClerk() {
  if (!secretKey) return null
  if (!client) client = createClerkClient({ secretKey })
  return client
}

/** Resolve a Clerk user's primary email address, or null if unavailable. */
export async function getUserEmail(userId: string): Promise<string | null> {
  const c = getClerk()
  if (!c) {
    console.warn("[clerk-user] CLERK_SECRET_KEY not set — cannot resolve email")
    return null
  }
  try {
    const user = await c.users.getUser(userId)
    const primary =
      user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId) ||
      user.emailAddresses[0]
    return primary?.emailAddress || null
  } catch (e: any) {
    console.error(`[clerk-user] lookup failed for ${userId}:`, e?.message || e)
    return null
  }
}
