import type { RequestHandler } from '@sveltejs/kit';

// Temporary diagnostics endpoint: the dashboard error boundary POSTs its
// stack here so we can read the exact crash source from `vercel logs` (the
// throw only reproduces in the authed client session, which we can't reach
// directly). Safe to delete once the crash is fixed.
export const POST: RequestHandler = async ({ request }) => {
	try {
		const body = (await request.json()) as { message?: string; stack?: string; location?: string };
		console.error('[client-error]', JSON.stringify(body));
	} catch {
		/* ignore */
	}
	return new Response(null, { status: 204 });
};
