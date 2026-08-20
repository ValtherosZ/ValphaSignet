import { GATEWAY_URL } from './gateway';

/**
 * Mobile auth state (module-level for M2 — persists across re-renders within
 * a session; on-device persistence lands with the Lynx storage module in M3).
 * The token is a 90-day `vat_` device token minted by the web app
 * (Settings → Mobile app → Generate) and verified by the gateway's existing
 * `verifyAppToken` — no Clerk-js needed on Lynx.
 */
let token: string | null = null;

const listeners = new Set<() => void>();

export function getToken(): string | null {
  return token;
}

export function setToken(t: string | null): void {
  token = t;
  for (const l of listeners) l();
}

export function subscribeAuth(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export type SessionInfo = { status: string } | null;

/** Verify the token against the gateway (user-scoped read). Background thread. */
export async function verifyToken(t: string): Promise<SessionInfo> {
  'background only';
  try {
    const res = await fetch(`${GATEWAY_URL}/subscription`, {
      headers: { Authorization: `Bearer ${t}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as SessionInfo;
  } catch {
    return null;
  }
}
