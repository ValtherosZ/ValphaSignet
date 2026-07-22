import type { RequestHandler } from '@sveltejs/kit';

/**
 * Same-origin image proxy for news thumbnails.
 *
 * News images load directly cross-origin from provider CDNs (Finnhub/Getty/…).
 * When an upstream URL is broken (returns an HTML error page), Chrome's ORB
 * blocks it from the <img> and logs `ERR_BLOCKED_BY_ORB`. Routing through this
 * proxy lets the server validate the response is actually an image; if not, it
 * serves a clean inline SVG placeholder (HTTP 200) so the browser never sees a
 * failure — no ORB, no onerror, no console noise.
 *
 * SSRF: restricted to https + a blocklist of obvious private/loopback hosts.
 */
const TIMEOUT_MS = 5000;

const BLOCKED_HOST_RE =
	/(^localhost$)|(^127\.)|(^10\.)|(^192\.168\.)|(^172\.(1[6-9]|2\d|3[01])\.)|(^169\.254\.)|(\.internal$)|(\.local$)|(^0\.)/;

const PLACEHOLDER_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><rect width="48" height="48" rx="6" fill="%23f1f5f9"/><path d="M14 31l6-7 5 5 9-11" stroke="%2394a3b8" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17" cy="17" r="2.6" fill="%2394a3b8"/></svg>';

function placeholder(): Response {
	return new Response(PLACEHOLDER_SVG, {
		status: 200,
		headers: {
			'content-type': 'image/svg+xml',
			'cache-control': 'public, max-age=300'
		}
	});
}

export const GET: RequestHandler = async ({ url }) => {
	const target = url.searchParams.get('url');
	if (!target) return placeholder();

	let parsed: URL;
	try {
		parsed = new URL(target);
	} catch {
		return placeholder();
	}

	// SSRF guard: https only, reject private/loopback hosts.
	if (parsed.protocol !== 'https:' || BLOCKED_HOST_RE.test(parsed.hostname)) {
		return placeholder();
	}

	try {
		const res = await fetch(target, {
			signal: AbortSignal.timeout(TIMEOUT_MS),
			headers: { 'user-agent': 'ValphaSignet-NewsImage/1.0' }
		});
		const ct = res.headers.get('content-type') ?? '';
		if (!res.ok || !ct.startsWith('image/')) {
			return placeholder();
		}
		const body = await res.arrayBuffer();
		return new Response(body, {
			status: 200,
			headers: {
				'content-type': ct,
				'cache-control': 'public, max-age=86400, immutable'
			}
		});
	} catch {
		return placeholder();
	}
};
