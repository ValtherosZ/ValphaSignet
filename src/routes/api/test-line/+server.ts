import type { RequestHandler } from '@sveltejs/kit';

export const GET: RequestHandler = async () => {
	const worker = process.env.WORKER_URL || process.env.VITE_WORKER_URL || '';
	const secret = process.env.INTERNAL_API_SECRET || '';
	if (!worker || !secret) {
		return Response.json({ ok: false, error: 'Worker not configured' }, { status: 503 });
	}
	try {
		const res = await fetch(`${worker.replace(/\/+$/, '')}/test-line`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(30_000)
		});
		const data = await res.json();
		return Response.json(data);
	} catch (e: any) {
		return Response.json({ ok: false, error: e?.message || 'fetch failed' }, { status: 502 });
	}
};
