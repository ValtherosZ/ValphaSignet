// Tiny fetch wrapper for the isolated Go microservice.
// The frontend calls this directly; it is NOT a TanStack Start server function.
// Auth: attaches the Clerk session JWT as a Bearer token so the Go service can
// verify it (JWKS) and resolve the user id — no Node.js backend involved.

const BASE = import.meta.env.VITE_GO_API_URL as string | undefined

export function isGoApiEnabled(): boolean {
  return Boolean(BASE)
}

export function goApiBaseUrl(): string | undefined {
  return BASE
}

/**
 * Fetch JSON from the Go service, injecting the Clerk session JWT.
 * Throws an Error with the server's `error` message on non-2xx responses.
 */
export async function goFetch<T>(path: string, init?: RequestInit): Promise<T> {
  if (!BASE) {
    throw new Error("RSI service is not configured (VITE_GO_API_URL is unset).")
  }

  const headers = new Headers(init?.headers)
  headers.set("Accept", "application/json")

  const token = await getClerkSessionToken()
  if (token) headers.set("Authorization", `Bearer ${token}`)

  const res = await fetch(`${BASE}${path}`, { ...init, headers })

  if (!res.ok) {
    let message = `Request failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) message = body.error
    } catch {
      /* keep default message */
    }
    throw new Error(message)
  }

  return (await res.json()) as T
}

/** Best-effort retrieval of the current Clerk session JWT from the browser global. */
async function getClerkSessionToken(): Promise<string | null> {
  if (typeof window === "undefined") return null
  const clerk = (window as unknown as { Clerk?: { session?: { getToken?: () => Promise<string | null> } } }).Clerk
  try {
    return (await clerk?.session?.getToken?.()) ?? null
  } catch {
    return null
  }
}
