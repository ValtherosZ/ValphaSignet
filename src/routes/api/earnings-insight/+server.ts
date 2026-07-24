import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async ({ url }) => {
	const symbol = url.searchParams.get('symbol') ?? '';
	const worker = process.env.WORKER_URL || process.env.VITE_WORKER_URL || '';
	const secret = process.env.INTERNAL_API_SECRET || '';
	if (!worker || !secret || !symbol) {
		return Response.json({ insight: null, symbol });
	}
	try {
		const res = await fetch(`${worker.replace(/\/+$/, '')}/earnings-insight?symbol=${encodeURIComponent(symbol)}`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(15_000)
		});
		return Response.json(await res.json());
	} catch {
		return Response.json({ insight: null, symbol });
	}
};
