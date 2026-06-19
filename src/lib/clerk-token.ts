// Keeps a fresh Clerk session JWT cached so HTMX (which uses XHR, not fetch)
// can attach it as `Authorization: Bearer <jwt>` on cross-origin requests to
// the Go gateway. Clerk tokens live ~60s; we refresh every 45s.

declare global {
  interface Window {
    Clerk?: {
      session?: {
        getToken: () => Promise<string | null>
      }
    }
  }
}

let cachedToken: string | null = null
let timer: ReturnType<typeof setInterval> | null = null

export function getCachedClerkToken(): string | null {
  return cachedToken
}

async function refresh(): Promise<void> {
  if (typeof window === "undefined" || !window.Clerk?.session) return
  try {
    cachedToken = await window.Clerk.session.getToken()
  } catch {
    cachedToken = null
  }
}

/** Begin polling Clerk for a fresh JWT. Safe to call multiple times. */
export function startClerkTokenRefresh(): void {
  if (typeof window === "undefined") return
  void refresh()
  if (timer) return
  timer = setInterval(() => void refresh(), 45_000)
}

export function stopClerkTokenRefresh(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  cachedToken = null
}
