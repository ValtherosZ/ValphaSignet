import { getAuth } from "@clerk/tanstack-start/server"

export async function getAuthUserId(request: Request): Promise<string | undefined> {
  try {
    const auth = await getAuth(request)
    return auth?.userId
  } catch {
    return undefined
  }
}
