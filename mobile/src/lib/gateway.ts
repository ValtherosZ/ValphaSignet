export const GATEWAY_URL =
  'https://valphasignet-gateway.napath8899.workers.dev';

export type GatewayStatus = 'checking' | 'online' | 'offline';

/** Ping the public /healthz endpoint (no auth). Runs on the background thread. */
export async function checkGateway(): Promise<boolean> {
  'background only';
  try {
    const res = await fetch(`${GATEWAY_URL}/healthz`, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}
