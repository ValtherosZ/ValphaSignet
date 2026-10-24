import type { RequestHandler } from '@sveltejs/kit';
import { workerUrl } from '@/lib/server/worker';
import { env } from '$env/dynamic/private';

const CRON_SECRET = env.CRON_SECRET;

function unauthorized() {
	return Response.json({ error: 'forbidden' }, { status: 403 });
}

/**
 * Warm the Worker's economic-calendar cache (L1 Cache API + L2 D1, 4h TTL)
 * so /calendar's economic fetch is always served warm. Vercel Hobby crons
 * are once-per-day only, so this entry (07:15 UTC daily) is just a morning
 * seed — the gateway Worker's tickEconomicCheck re-warms on a true 4h
 * cadence (just before each TTL lapse) so no user ever pays the scrape.
 *
 * Deliberately only pings the Worker (single request): the Worker's own
 * cacheGet/cachePut path writes through, so one authenticated GET warms both
 * layers. A failure here is non-fatal — the next request warms on demand.
 */
export const GET: RequestHandler = async ({ request }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const worker = workerUrl();
	if (!worker) return new Response('worker url not configured', { status: 503 });

	const start = Date.now();
	const INTERNAL_SECRET = env.INTERNAL_API_SECRET || '';
	try {
		const res = await fetch(`${worker}/economic-calendar`, {
			headers: { Authorization: `Bearer ${INTERNAL_SECRET}` },
			signal: AbortSignal.timeout(15_000)
		});
		const events = res.ok ? ((await res.json()) as unknown[]) : [];
		return Response.json({
			ok: res.ok,
			events: Array.isArray(events) ? events.length : 0,
			ms: Date.now() - start
		});
	} catch (e) {
		return Response.json(
			{ ok: false, error: e instanceof Error ? e.message : 'unknown', ms: Date.now() - start },
			{ status: 200 }
		);
	}
};
