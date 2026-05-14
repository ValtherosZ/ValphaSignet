import { getAuth } from "@clerk/tanstack-start/server"

export async function getAuthUserId(request: Request): Promise<string | undefined> {
  try {
    const url = new URL(request.url)
    const headerUserId = request.headers.get("x-clerk-user-id")
    if (headerUserId) return headerUserId

    const auth = await getAuth(request)
    return auth.userId ?? undefined
  } catch {
    return undefined
  }
}
