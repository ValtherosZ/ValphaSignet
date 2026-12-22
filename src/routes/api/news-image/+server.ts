import type { RequestHandler } from '@sveltejs/kit';
import {
	safeImageUrl,
	isServableImageType,
	readUpTo,
	REDIRECT_STATUSES,
	MAX_REDIRECTS,
	MAX_IMAGE_BYTES
} from '@/lib/server/news-image-guard';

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
 * What may be fetched and what may be served is decided in
 * `news-image-guard.ts` (unit-tested): https provider hosts only, redirects
 * followed by hand with every hop validated, and raster image types only.
 */
const TIMEOUT_MS = 5000;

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
	let current = target ? safeImageUrl(target) : null;
	if (!current) return placeholder();

	for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
		let res: Response;
		try {
			res = await fetch(current, {
				// By hand: `fetch` on "follow" let a public host bounce the
				// request to a private one, past the host check.
				redirect: 'manual',
				signal: AbortSignal.timeout(TIMEOUT_MS),
				headers: { 'user-agent': 'ValphaSignet-NewsImage/1.0' }
			});
		} catch {
			return placeholder();
		}

		if (REDIRECT_STATUSES.has(res.status)) {
			const location = res.headers.get('location');
			if (!location || hop === MAX_REDIRECTS) return placeholder();
			let next: string;
			try {
				next = new URL(location, current).toString();
			} catch {
				return placeholder();
			}
			// The redirect target gets exactly the checks the first URL got.
			current = safeImageUrl(next);
			if (!current) return placeholder();
			continue;
		}

		const contentType = res.headers.get('content-type');
		if (!res.ok || !isServableImageType(contentType)) return placeholder();
		if (Number(res.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) return placeholder();
		const body = await readUpTo(res.body, MAX_IMAGE_BYTES).catch(() => null);
		if (!body) return placeholder();

		return new Response(body, {
			status: 200,
			headers: {
				'content-type': contentType!.split(';')[0].trim().toLowerCase(),
				'cache-control': 'public, max-age=86400, immutable',
				// Defence in depth behind the raster-only rule above.
				'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
				'x-content-type-options': 'nosniff'
			}
		});
	}
	return placeholder();
};
