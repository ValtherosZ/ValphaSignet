/**
 * Stripe session helpers (browser path).
 *
 * Calls the Worker gateway (`${VITE_WORKER_URL}/stripe/*`) with the Clerk
 * app-token bearer — same pattern as `engine-fetch.ts`. Callers obtain the
 * token via `useAuth().getToken()` (called at component init). Falls back to
 * the BFF routes (`/api/stripe/*`, cookie-authed) when the Worker isn't
 * configured.
 */
async function stripePost(path: string, token: string | null, body?: unknown): Promise<string | null> {
	// SDK transports: worker() when configured (bearer), else the cookie-authed
	// BFF twin route. ApiError carries the server's {error} message.
	const { worker, workerConfigured, bff } = await import('$lib/api-client/index');
	const useWorker = workerConfigured();
	const url = useWorker ? path : path.replace('/stripe', '/api/stripe');
	const data = useWorker
		? await worker<{ url?: string }>(url, token, { method: 'POST', body: body ?? {} })
		: await bff<{ url?: string }>(url, { method: 'POST', body: body ?? {} });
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
