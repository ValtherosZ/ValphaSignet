import type { RequestHandler } from '@sveltejs/kit';
import { supabaseAdmin } from '@/lib/db/supabase-client';
import { env } from '$env/dynamic/private';

const CRON_SECRET = env.CRON_SECRET;

function unauthorized() {
	return Response.json({ error: 'forbidden' }, { status: 403 });
}

/**
 * Warm the cached_sectors table by fetching fresh sector aggregates from
 * TradingView. Vercel Hobby crons are once-per-day only — this entry runs
 * 13:30 UTC weekdays as a daily seed, while the gateway Worker's
 * tickKeepVercelWarm re-hits /api/screener?mode=sectors every 5 min during
 * market hours to keep the cache fresh through the trading day.
 *
 * If TradingView returns empty (blocked / rate-limited), the existing
 * cache is preserved — we never overwrite good data with empty data.
 */
export const GET: RequestHandler = async ({ request }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	const start = Date.now();
	const { fetchSectorAggregates } = await import('@/lib/server/screener');

	const sectors = await fetchSectorAggregates();

	if (sectors.length === 0) {
		return Response.json({
			ok: true,
			fresh: 0,
			skipped: true,
			reason: 'TradingView returned empty — keeping existing cache',
			ms: Date.now() - start,
		});
	}

	const { error } = await (supabaseAdmin as any)
		.from('cached_sectors')
		.update({
			data: JSON.stringify(sectors),
			updated_at: new Date().toISOString(),
		})
		.eq('id', 1);

	if (error) {
		return Response.json({ ok: false, error: error.message, ms: Date.now() - start }, { status: 500 });
	}

	return Response.json({
		ok: true,
		fresh: sectors.length,
		ms: Date.now() - start,
	});
};
