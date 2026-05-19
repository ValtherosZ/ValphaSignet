import { getAuth } from "@clerk/tanstack-start/server"

export async function getAuthUserId(request: Request): Promise<string | undefined> {
  try {
    const headerUserId = request.headers.get("x-clerk-user-id")
    if (headerUserId) return headerUserId

    const auth = await getAuth(request)
    if (auth?.userId) return auth.userId
  } catch {}

  try {
    const { auth } = await import("@clerk/tanstack-start/server")
    const result = await auth()
    if (result?.userId) return result.userId
  } catch {}

  return undefined
}
