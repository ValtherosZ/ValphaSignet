import type { RequestHandler } from '@sveltejs/kit';

// Diagnostics endpoint: the root error boundary (+error.svelte) POSTs its
// message/stack here so the exact crash source is readable in `vercel logs`
// (the throw only reproduces in the authed client session, which we can't
// reach directly).

/** Same-origin only — the boundary fetches a relative URL, so anything else is spam. */
const MAX_BODY_BYTES = 8_192; // stack traces truncate well below this

export const POST: RequestHandler = async ({ request }) => {
	const origin = request.headers.get('origin');
	if (origin) {
		// Browsers always send Origin on cross-origin POSTs; same-origin may
		// omit it (fetch same-origin sends Origin only for CORS/POST — SvelteKit
		// relative fetch includes it in most browsers, absence = allow).
		try {
			const o = new URL(origin);
			if (o.host !== new URL(request.url).host) return new Response(null, { status: 403 });
		} catch {
			return new Response(null, { status: 403 });
		}
	}
	try {
		const raw = await request.text();
		if (raw.length > MAX_BODY_BYTES) return new Response(null, { status: 413 });
		const body = JSON.parse(raw) as { message?: string; stack?: string; location?: string };
		console.error(
			'[client-error]',
			JSON.stringify({
				message: typeof body.message === 'string' ? body.message.slice(0, 500) : undefined,
				stack: typeof body.stack === 'string' ? body.stack.slice(0, 2000) : undefined,
				location: typeof body.location === 'string' ? body.location.slice(0, 300) : undefined
			})
		);
	} catch {
		/* ignore malformed */
	}
	return new Response(null, { status: 204 });
};
