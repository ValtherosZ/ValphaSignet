import type { RequestHandler } from '@sveltejs/kit';

// Permanent diagnostics endpoint: the root error boundary (+error.svelte)
// POSTs its message/stack here so client-side crashes surface in `vercel
// logs` as [client-error] lines — the throw often only reproduces in an
// authed browser session we can't reach directly. Hardened in #57:
// cross-origin 403, >8KB 413, truncated fields. Inspect with:
//   npx vercel logs --environment production | grep client-error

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
		const body = JSON.parse(raw) as {
			message?: string;
			stack?: string;
			location?: string;
			kind?: string;
			detail?: string;
		};
		console.error(
			'[client-error]',
			JSON.stringify({
				kind: typeof body.kind === 'string' ? body.kind.slice(0, 64) : undefined,
				message: typeof body.message === 'string' ? body.message.slice(0, 500) : undefined,
				stack: typeof body.stack === 'string' ? body.stack.slice(0, 2000) : undefined,
				location: typeof body.location === 'string' ? body.location.slice(0, 300) : undefined,
				detail: typeof body.detail === 'string' ? body.detail.slice(0, 300) : undefined
			})
		);
	} catch {
		/* ignore malformed */
	}
	return new Response(null, { status: 204 });
};
