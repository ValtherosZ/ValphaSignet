/**
 * URL and content rules for the `/api/news-image` proxy.
 *
 * The proxy fetches a URL taken from the query string and serves the result
 * under the app's own origin, so two things must never get through:
 *
 *   - a request to a private network (SSRF). The old guard was an https
 *     check plus a block list of private IPv4 ranges, and `fetch` followed
 *     redirects on its own — so a public host could bounce the request to a
 *     private one, and IPv6 or non-dotted IP forms slipped past the regex;
 *   - content that can run script when the proxy URL is opened directly. An
 *     SVG from any host was served as `image/svg+xml` on valphasignet.xyz:
 *     script execution on the app's origin from a link.
 *
 * Pure (no SvelteKit imports) so the rules are unit-tested in
 * news-image-guard.test.ts.
 */

/** Every IPv4 literal, in any notation. The WHATWG URL parser has already turned decimal, hex and octal forms into a dotted quad. */
const IPV4_LITERAL_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

/** Private, loopback and link-local names that are not IP literals. Applied to the normalised hostname. */
const BLOCKED_HOST_RE =
	/(^localhost$)|(\.localhost$)|(^127\.)|(^10\.)|(^192\.168\.)|(^172\.(1[6-9]|2\d|3[01])\.)|(^169\.254\.)|(^0\.)|(\.internal$)|(\.local$)/;

/**
 * The URL the proxy may fetch, or null. https only, no credentials, no IP
 * literal, no private or loopback host. The trailing dot is dropped first
 * (`localhost.` is `localhost`).
 */
export function safeImageUrl(raw: string): URL | null {
	let url: URL;
	try {
		url = new URL(raw);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:') return null;
	// `https://user:pass@host/` has no legitimate use here and has been used
	// to confuse host checks.
	if (url.username || url.password) return null;
	// IPv6 literals keep their brackets in `hostname`.
	if (url.hostname.startsWith('[')) return null;
	const host = url.hostname.toLowerCase().replace(/\.+$/, '');
	if (!host || IPV4_LITERAL_RE.test(host) || BLOCKED_HOST_RE.test(host)) return null;
	return url;
}

/** Raster image types only. SVG can carry script and is never served. */
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif']);

/** True for an image type the proxy may pass through (parameters such as `; charset=` are ignored). */
export function isServableImageType(contentType: string | null | undefined): boolean {
	if (!contentType) return false;
	return ALLOWED_TYPES.has(contentType.split(';')[0].trim().toLowerCase());
}

/** 3xx statuses the proxy follows by hand, one validated hop at a time. */
export const REDIRECT_STATUSES: ReadonlySet<number> = new Set([301, 302, 303, 307, 308]);

export const MAX_REDIRECTS = 3;

/** A news thumbnail is a few hundred KB. Five megabytes is generous and bounds the proxy's use as a bandwidth relay. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Read a body up to `max` bytes. Resolves null when the body is larger (the
 * stream is cancelled, so the rest is not downloaded). The buffer is always
 * an `ArrayBuffer`-backed one so it can be handed to `new Response()`.
 */
export async function readUpTo(
	body: ReadableStream<Uint8Array> | null,
	max: number
): Promise<Uint8Array<ArrayBuffer> | null> {
	if (!body) return new Uint8Array(new ArrayBuffer(0));
	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > max) {
			await reader.cancel().catch(() => {});
			return null;
		}
		chunks.push(value);
	}
	const out = new Uint8Array(new ArrayBuffer(size));
	let offset = 0;
	for (const chunk of chunks) {
		out.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return out;
}
