/**
 * `GET /news?category=general&limit=15` — market news.
 *
 * Port of the BFF route (`src/routes/api/market-news/+server.ts`): D1
 * `cached_news` (fresh-by-TTL) -> Finnhub `/news` fallback -> write-through.
 * The cached row is a single JSON blob keyed by category (warmed by cron).
 */
import type { Env, NewsItem } from '../env';
import { readCachedNews, upsertCachedNews, NEWS_CATEGORIES } from '../db';
import { withBudget } from '../providers/finnhub';
import { kvGet, kvPut } from '../lib/kv-cache';

const NEWS_TTL_SECS = 5 * 60;
const FINNHUB_BASE = 'https://finnhub.io/api/v1';

function mapFinnhub(raw: unknown[]): NewsItem[] {
	return raw.map((n) => ({
		headline: (n as { headline?: string }).headline || '',
		source: (n as { source?: string }).source || '',
		url: (n as { url?: string }).url || '',
		image: (n as { image?: string }).image || '',
		datetime: (n as { datetime?: number }).datetime ?? null,
		summary: (n as { summary?: string }).summary || '',
		related: (n as { related?: string }).related || ''
	}));
}

export async function handleNews(env: Env, search: URLSearchParams): Promise<Response> {
	const category = search.get('category') || 'general';
	// Allowlist: category is a D1 cache KEY, so an arbitrary value would let
	// any authed user create unbounded cached_news rows.
	if (!(NEWS_CATEGORIES as readonly string[]).includes(category)) {
		return Response.json({ error: 'invalid category' }, { status: 400 });
	}
	const limit = Math.min(parseInt(search.get('limit') || '15') || 15, 30);

	// API_CACHE front layer (60s min TTL satisfied by NEWS_TTL_SECS).
	const kvKey = `news:${category}:${limit}`;
	const cached = await kvGet<NewsItem[]>(env, kvKey);
	if (cached) return Response.json(cached.slice(0, limit));

	const cutoff = new Date(Date.now() - NEWS_TTL_SECS * 1000).toISOString();
	const persisted = await readCachedNews(env.DB, category, cutoff).catch(() => null);
	if (persisted && persisted.length > 0) {
		const sliced = persisted.slice(0, limit);
		await kvPut(env, kvKey, sliced, NEWS_TTL_SECS).catch(() => {});
		return Response.json(sliced);
	}

	if (!env.FINNHUB_API_KEY) {
		return Response.json({ error: 'news unavailable' }, { status: 502 });
	}

	const items = await withBudget(env, async () => {
		const res = await fetch(
			`${FINNHUB_BASE}/news?category=${encodeURIComponent(category)}&token=${env.FINNHUB_API_KEY}`,
			{ signal: AbortSignal.timeout(8_000) }
		);
		if (!res.ok) return null;
		const raw = await res.json();
		return mapFinnhub(Array.isArray(raw) ? raw : []);
	});

	if (!items || items.length === 0) {
		// Stale D1 fallback — serve whatever's cached even if expired.
		const stale = await env.DB
			.prepare('SELECT items FROM cached_news WHERE category = ?')
			.bind(category)
			.first<{ items: string }>()
			.catch(() => null);
		if (stale) {
			try {
				return Response.json((JSON.parse(stale.items) as NewsItem[]).slice(0, limit));
			} catch {}
		}
		return Response.json({ error: 'news unavailable' }, { status: 502 });
	}

	await kvPut(env, kvKey, items.slice(0, limit), NEWS_TTL_SECS).catch(() => {});
	await upsertCachedNews(env.DB, category, items).catch(() => {});
	return Response.json(items.slice(0, limit));
}
