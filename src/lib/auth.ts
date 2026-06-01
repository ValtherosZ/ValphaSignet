import { getAuth } from "@clerk/tanstack-start/server"

export async function getAuthUserId(request: Request): Promise<string | undefined> {
  try {
    const auth = await getAuth(request)
    if (auth?.userId) return auth.userId
  } catch {}

  const headerUserId = request.headers.get("x-clerk-user-id")
  if (headerUserId) return headerUserId

  return undefined
}
