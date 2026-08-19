import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

export const GET: RequestHandler = async (event) => {
	const { url } = event;

	// Auth + premium tier gate — AI earnings insights are a paid feature.
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { isAtLeast } = await import('@/lib/server/subscription');
	const status = await getSubscriptionStatus(userId);
	if (!isAtLeast(status, 'premium')) {
		return Response.json(
			{ error: 'AI earnings insights are available on Premium and Investor plans.' },
			{ status: 403 },
		);
	}

	const symbol = url.searchParams.get('symbol') ?? '';
	const worker = env.WORKER_URL || env.VITE_WORKER_URL || '';
	const secret = env.INTERNAL_API_SECRET || '';
	if (!worker || !secret || !symbol) {
		return Response.json({ insight: null, symbol });
	}
	try {
		const res = await fetch(`${worker.replace(/\/+$/, '')}/earnings-insight?symbol=${encodeURIComponent(symbol)}`, {
			headers: { Authorization: `Bearer ${secret}` },
			signal: AbortSignal.timeout(15_000)
		});
		if (!res.ok) return Response.json({ insight: null, symbol });
		try {
			const data = (await res.json()) as { insight?: unknown };
			// Guard the shape: upstream error JSON ({error:…}) must never be
			// forwarded as a 200 with a missing insight key.
			if (typeof data !== 'object' || data === null || !('insight' in data)) {
				return Response.json({ insight: null, symbol });
			}
			return Response.json(data);
		} catch {
			// Upstream sent a non-JSON body (e.g. plain-text error) — degrade.
			return Response.json({ insight: null, symbol });
		}
	} catch {
		return Response.json({ insight: null, symbol });
	}
};
