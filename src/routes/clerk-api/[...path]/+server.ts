/**
 * Thin reverse proxy: forwards /clerk-api/* requests to the Worker gateway,
 * which handles KV caching + upstream Clerk FAPI calls.
 *
 * Same-origin: the browser sees /clerk-api on www.valphasignet.xyz, so
 * cookies (__client, __client_uat) flow automatically. The SvelteKit
 * server forwards the full request to the Worker and passes the response
 * (including Set-Cookie) back unchanged.
 */
import type { RequestHandler } from './$types';

const WORKER_BASE = process.env.WORKER_URL || process.env.VITE_WORKER_URL || 'https://valphasignet-gateway.napath8899.workers.dev';

export const fallback: RequestHandler = async ({ request, url }) => {
	const workerUrl = `${WORKER_BASE}/clerk-api${url.pathname.replace(/^\/clerk-api/, '')}${url.search}`;

	const headers = new Headers();
	for (const [k, v] of request.headers) {
		const lk = k.toLowerCase();
		if (lk === 'host' || lk === 'content-length') continue;
		headers.set(k, v);
	}

	const body = request.method !== 'GET' && request.method !== 'HEAD'
		? await request.arrayBuffer()
		: undefined;

	let upstream: Response;
	try {
		upstream = await fetch(workerUrl, {
			method: request.method,
			headers,
			body
		});
	} catch {
		return Response.json({ error: 'Clerk proxy unreachable' }, { status: 502 });
	}

	const respHeaders = new Headers();
	for (const [k, v] of upstream.headers) {
		const lk = k.toLowerCase();
		if (lk === 'content-encoding' || lk === 'content-length' || lk === 'transfer-encoding') continue;
		respHeaders.set(k, v);
	}

	const respBody = await upstream.arrayBuffer();
	return new Response(respBody, {
		status: upstream.status,
		headers: respHeaders
	});
};
