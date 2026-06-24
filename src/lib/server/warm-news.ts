export interface WarmNewsResult {
	ok: boolean;
	count: number;
	ms: number;
	skipped?: boolean;
	reason?: string;
	error?: string;
}

/**
 * Fetch general market news from Finnhub, normalised to the wire shape the
 * `/api/market-news` endpoint serves (consumed client-side by `normalizeFinnhub`).
 */
async function fetchFinnhubMarketNews(limit: number): Promise<Record<string, unknown>[]> {
	const FINNHUB_KEY = process.env.FINNHUB_API_KEY || 'demo';
	const res = await fetch(`https://finnhub.io/api/v1/news?category=general&token=${FINNHUB_KEY}`, {
		signal: AbortSignal.timeout(10_000),
	});
	if (!res.ok) throw new Error(`Finnhub ${res.status} ${res.statusText}`);
	const raw: unknown = await res.json();
	if (!Array.isArray(raw)) return [];
	return (raw as Record<string, any>[])
		.slice(0, limit)
		.map((n) => ({
			headline: n.headline || '',
			source: n.source || '',
			url: n.url || '',
			image: n.image || '',
			datetime: n.datetime,
			summary: n.summary || '',
			related: n.related || '',
		}));
}

/**
 * Refresh the `cached_news` table with the latest market headlines. Called by
 * the Vercel Cron pre-warm so the first user of the day doesn't hit Finnhub.
 * Read-through writes from `/api/market-news` keep the row fresh between runs.
 */
export async function warmMarketNews(limit = 30): Promise<WarmNewsResult> {
	const start = Date.now();
	try {
		const { upsertCachedNews } = await import('@/lib/db/cached-news');
		const items = await fetchFinnhubMarketNews(limit);
		if (items.length === 0) {
			const ms = Date.now() - start;
			return { ok: true, count: 0, ms, skipped: true, reason: 'no items from provider' };
		}
		await upsertCachedNews('general', items);
		const ms = Date.now() - start;
		console.log(`[warm-news] warmed ${items.length} items ${ms}ms`);
		return { ok: true, count: items.length, ms };
	} catch (e: any) {
		const ms = Date.now() - start;
		console.error('[warm-news] error:', e?.message || e);
		return { ok: false, count: 0, ms, error: e?.message || 'unknown' };
	}
}
