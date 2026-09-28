/**
 * `POST /sentry-envelope` — Sentry ingest relay on the Worker (WRAP-S3).
 *
 * Mirrors the app's `/api/sentry-tunnel` (src/routes/api/sentry-tunnel/+server.ts):
 * the browser SDK POSTs envelopes here instead of *.ingest.sentry.io (blocked
 * by CSP connect-src + ad-blockers, and this keeps client telemetry on the
 * same edge as the app's data — immune to Vercel cold starts).
 *
 * Security: the relay target is derived from the DSN embedded in the
 * envelope's first line and MUST match a Sentry ingest host — this is never
 * an open proxy. Envelope size is capped (the SDK's own cap is larger, but
 * nothing legitimate comes close). No DSN validation beyond the host: Sentry
 * drops envelopes whose embedded DSN/public-key doesn't match a project.
 */

/** Same allowlist as the BFF tunnel: US + EU Sentry ingest hosts. */
const INGEST_HOST = /\.ingest(\.us|\.eu)?\.sentry\.io$/;
const MAX_ENVELOPE_BYTES = 256 * 1024;
const UPSTREAM_TIMEOUT_MS = 10_000;

export async function handleSentryTunnel(request: Request): Promise<Response> {
	if (request.method !== 'POST') {
		return new Response('Method not allowed', { status: 405 });
	}

	const envelope = await request.text();

	if (envelope.length > MAX_ENVELOPE_BYTES) {
		return new Response('Envelope too large', { status: 413 });
	}

	// First line of a Sentry envelope is JSON containing the DSN.
	const headerLine = envelope.split('\n', 1)[0] ?? '';
	let dsn: URL | null = null;
	try {
		const parsed = JSON.parse(headerLine) as { dsn?: string };
		if (typeof parsed.dsn === 'string') dsn = new URL(parsed.dsn);
	} catch {
		dsn = null;
	}
	if (!dsn || !INGEST_HOST.test(dsn.hostname)) {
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
			signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
		});
		// 2xx from Sentry — drain and acknowledge.
		return new Response(null, { status: res.ok ? 204 : res.status });
	} catch {
		// Upstream hiccup — the SDK retries envelopes anyway.
		return new Response(null, { status: 502 });
	}
}
