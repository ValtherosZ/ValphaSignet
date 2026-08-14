/**
 * Stripe session helpers (browser path).
 *
 * Calls the Worker gateway (`${VITE_WORKER_URL}/stripe/*`) with the Clerk
 * app-token bearer — same pattern as `engine-fetch.ts`. Callers obtain the
 * token via `useAuth().getToken()` (called at component init). Falls back to
 * the BFF routes (`/api/stripe/*`, cookie-authed) when the Worker isn't
 * configured.
 */
const workerUrl = (typeof window !== 'undefined' && import.meta.env.VITE_WORKER_URL) || '';

async function stripePost(path: string, token: string | null, body?: unknown): Promise<string | null> {
	const useWorker = !!workerUrl;
	const url = useWorker ? `${workerUrl.replace(/\/+$/, '')}${path}` : path.replace('/stripe', '/api/stripe');
	const res = await fetch(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			...(useWorker && token ? { Authorization: `Bearer ${token}` } : {})
		},
		body: JSON.stringify(body ?? {}),
		signal: AbortSignal.timeout(10_000)
	});
	const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
	if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
	return data.url ?? null;
}

/** Create a Premium checkout session; resolves to the Stripe Checkout URL. */
export function createCheckoutSession(
	token: string | null,
	plan: string,
	cadence: string
): Promise<string | null> {
	return stripePost('/stripe/checkout', token, { plan, cadence });
}

/** Create a billing-portal session (manage payment / cancel). */
export function createPortalSession(token: string | null): Promise<string | null> {
	return stripePost('/stripe/portal', token);
}
