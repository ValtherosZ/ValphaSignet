import { getAuth } from "@clerk/tanstack-start/server"

export async function getAuthUserId(request: Request): Promise<string | undefined> {
  try {
    const auth = await getAuth(request)
    console.log("[Auth] userId:", auth.userId, "isSignedIn:", auth.isSignedIn)
    return auth.userId ?? undefined
  } catch (e) {
    console.error("[Auth] getAuth failed:", e)
    return undefined
  }
}
