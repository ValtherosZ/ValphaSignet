import type { RequestHandler } from '@sveltejs/kit';

/**
 * `POST /api/sentry-tunnel` — same-origin relay for the browser Sentry SDK.
 *
 * The enforcing CSP `connect-src` doesn't allow *.ingest.sentry.io, and
 * ad-blockers block it at the network level — both silently ate client error
 * telemetry. With `tunnel: '/api/sentry-tunnel'` the SDK POSTs envelopes to
 * our own origin ('self' is CSP-allowed) and this endpoint forwards them.
 *
 * Security: only hosts ending in `.ingest.sentry.io` are forwarded — the
 * endpoint must never act as an open proxy. The target is derived from the
 * DSN embedded in the envelope's first line (the SDK includes it), not from
 * client-controlled URL params.
 *
 * `csrf = false`: the Sentry SDK POSTs with `Content-Type: text/plain`, which
 * SvelteKit's built-in CSRF guard rejects with 403. Safe to disable here —
 * the envelope + host allowlist above is the actual gate.
 */
export const csrf = false;

export const POST: RequestHandler = async ({ request }) => {
	const envelope = await request.text();

	// First line of a Sentry envelope is JSON containing the DSN.
	const headerLine = envelope.split('\n', 1)[0] ?? '';
	let dsn: URL | null = null;
	try {
		const parsed = JSON.parse(headerLine) as { dsn?: string };
		if (typeof parsed.dsn === 'string') dsn = new URL(parsed.dsn);
	} catch {
		dsn = null;
	}
	if (!dsn || !dsn.hostname.endsWith('.ingest.sentry.io')) {
		return new Response('Invalid envelope', { status: 400 });
	}

	const projectId = dsn.pathname.replace(/^\/+/, '');
	if (!projectId) return new Response('Invalid envelope', { status: 400 });

	const upstream = `https://${dsn.hostname}/api/${projectId}/envelope/`;
	try {
		const res = await fetch(upstream, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-sentry-envelope' },
			body: envelope,
			signal: AbortSignal.timeout(10_000)
		});
		// 2xx from Sentry — drain and acknowledge.
		return new Response(null, { status: res.ok ? 204 : res.status });
	} catch {
		// Upstream hiccup — the SDK retries envelopes anyway.
		return new Response(null, { status: 502 });
	}
};
