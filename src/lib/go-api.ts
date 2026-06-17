// Base-URL helper for the isolated Go RSI microservice.
// The endpoint is public and returns an HTML fragment consumed by HTMX,
// so the client needs only the base URL (no fetch/auth helper).

const BASE = import.meta.env.VITE_GO_API_URL as string | undefined

export function isGoApiEnabled(): boolean {
  return Boolean(BASE)
}

export function goApiBaseUrl(): string | undefined {
  return BASE
}
