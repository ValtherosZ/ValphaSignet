import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') ?? '';
	const worker = env.WORKER_URL || env.VITE_WORKER_URL || '';
	const secret = env.INTERNAL_API_SECRET || '';
	if (!worker || !secret || !symbol) {
		return Response.json({ url: null, logoid: null });
	}
	try {
		const res = await fetch(`${worker.replace(/\/+$/, '')}/logoid/${encodeURIComponent(symbol)}`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(10_000)
		});
		return Response.json(await res.json());
	} catch {
		return Response.json({ url: null, logoid: null });
	}
};
