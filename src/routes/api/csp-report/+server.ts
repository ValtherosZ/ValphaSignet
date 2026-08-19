import type { RequestHandler } from '@sveltejs/kit';

// CSP violation sink for the Report-Only header set in src/hooks.server.ts.
// Browsers POST a CSP report document here; we log a truncated single line so
// real violations surface in `vercel logs` as [csp] entries. Same hardening
// as /api/client-error: cross-origin POSTs rejected, payload capped.

const MAX_BODY_BYTES = 8_192;

interface CspReportBody {
	'csp-report'?: {
		'document-uri'?: string;
		'violated-directive'?: string;
		'blocked-uri'?: string;
		'source-file'?: string;
	};
}

export const POST: RequestHandler = async ({ request }) => {
	const origin = request.headers.get('origin');
	if (origin) {
		try {
			if (new URL(origin).host !== new URL(request.url).host) {
				return new Response(null, { status: 403 });
			}
		} catch {
			return new Response(null, { status: 403 });
		}
	}
	try {
		const raw = await request.text();
		if (raw.length > MAX_BODY_BYTES) return new Response(null, { status: 413 });
		const body = JSON.parse(raw) as CspReportBody;
		const r = body['csp-report'] ?? {};
		const s = (v: string | undefined, n: number): string | undefined =>
			typeof v === 'string' ? v.slice(0, n) : undefined;
		console.error(
			'[csp]',
			JSON.stringify({
				directive: s(r['violated-directive'], 100),
				blocked: s(r['blocked-uri'], 300),
				source: s(r['source-file'], 200),
				document: s(r['document-uri'], 200)
			})
		);
	} catch {
		/* ignore malformed */
	}
	return new Response(null, { status: 204 });
};
