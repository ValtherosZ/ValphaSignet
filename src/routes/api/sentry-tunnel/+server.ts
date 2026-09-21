import type { RequestHandler } from '@sveltejs/kit';

/**
 * `POST /api/sentry-tunnel` — same-origin relay for the browser Sentry SDK.
 *
 * The enforcing CSP `connect-src` doesn't allow *.ingest.sentry.io, and
 * ad-blockers block it at the network level — both silently ate client error
 * telemetry. With `tunnel: '/api/sentry-tunnel'` the SDK POSTs envelopes to
 * our own origin ('self' is CSP-allowed) and this endpoint forwards them.
 *
 * Security: only Sentry ingest hosts are forwarded — the endpoint must
 * never act as an open proxy. Both regions are allowed: the EU host ends
 * `.ingest.sentry.io`, the US host ends `.ingest.us.sentry.io` (this app's
 * DSN is US). The target is derived from the DSN embedded in the envelope's
 * first line (the SDK includes it), not from client-controlled URL params.
 *
 * NOTE on CSRF: the Sentry SDK POSTs envelopes as `text/plain`, which
 * SvelteKit's built-in CSRF guard rejects (403) — and `csrf = false` is a
 * page-only option, NOT valid on +server.ts. Instead, the client init
 * (hooks.client.ts) rewrites the request content-type to
 * `application/x-sentry-envelope` via `transportOptions.fetchFunction`,
 * which the guard doesn't classify as a form submission. Same-origin +
 * the host allowlist above remain the actual gates.
 */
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
	if (!dsn || !/\.ingest(\.us|\.eu)?\.sentry\.io$/.test(dsn.hostname)) {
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
