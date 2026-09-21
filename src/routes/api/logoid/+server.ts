import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') ?? '';
	const worker = env.WORKER_URL || env.VITE_WORKER_URL || '';
	const secret = env.INTERNAL_API_SECRET || '';
	if (!worker || !secret || !symbol) {
		return Response.json({ url: null, logoid: null }, { headers: { 'Cache-Control': 'private, max-age=600' } });
	}
	try {
		const res = await fetch(`${worker.replace(/\/+$/, '')}/logoid/${encodeURIComponent(symbol)}`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(10_000)
		});
		if (!res.ok) return Response.json({ url: null, logoid: null }, { headers: { 'Cache-Control': 'private, max-age=600' } });
		try {
			const data = (await res.json()) as { url?: string | null; logoid?: string | null };
			// Guard the shape: upstream error JSON ({error:…}) must never be
			// forwarded as a 200 with missing url/logoid keys.
			if (typeof data !== 'object' || data === null || !('logoid' in data)) {
				return Response.json({ url: null, logoid: null }, { headers: { 'Cache-Control': 'private, max-age=600' } });
			}
			// Logos are symbol-scoped public data — cache in the browser so
			// repeat visits cost zero requests (TanStack's in-memory cache dies
			// with the tab, so without this every hard load refetched every
			// logo). Hits: 1 day; misses: 10 min so late-resolving logos appear
			// on the next visit.
			const cacheControl =
				data.url != null ? 'private, max-age=86400' : 'private, max-age=600';
			return Response.json(data, { headers: { 'Cache-Control': cacheControl } });
		} catch {
			// Upstream sent a non-JSON body (e.g. plain-text error) — degrade.
			return Response.json({ url: null, logoid: null }, { headers: { 'Cache-Control': 'private, max-age=600' } });
		}
	} catch {
		return Response.json({ url: null, logoid: null }, { headers: { 'Cache-Control': 'private, max-age=600' } });
	}
};
