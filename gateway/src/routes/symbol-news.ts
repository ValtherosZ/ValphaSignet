/**
 * `GET /news/:symbol` — per-symbol company news (Finnhub, D1 cached).
 *
 * Finnhub's `/company-news` endpoint returns articles relevant to a single
 * ticker. Cached in D1 `cached_symbol_news` (5min TTL) with stale fallback
 * so the BFF never has to hit Yahoo directly (fixes cold-start delay).
 */
import type { Env, NewsItem } from '../env';
import { withBudget } from '../providers/finnhub';
import { fetchYahooSymbolNews } from '../providers/yahoo';
import { kvGet, kvPut } from '../lib/kv-cache';
import type { ExecCtx } from './news';

const NEWS_TTL_SECS = 10 * 60;
const EDGE_CACHE = 'public, max-age=60, s-maxage=300, stale-while-revalidate=300';
const FINNHUB_BASE = 'https://finnhub.io/api/v1';

export async function handleSymbolNews(env: Env, symbol: string, ctx?: ExecCtx): Promise<Response> {
	// Fire-and-forget write-through when an execution context is available.
	const background = (p: Promise<unknown>): void => {
		if (ctx) ctx.waitUntil(p);
	};
	const sym = symbol.toUpperCase();
	if (!/^[A-Z0-9.-]{1,10}$/.test(sym)) {
		return Response.json([]);
	}

	// API_CACHE front layer — skips both the D1 read and the provider fetch
	// for hot symbols (same pattern as /news).
	const kvKey = `news-s:${sym}`;
	const kvCached = await kvGet<unknown[]>(env, kvKey);
	if (kvCached) return Response.json(kvCached, { headers: { 'Cache-Control': EDGE_CACHE, 'x-kv-cache': 'HIT' } });

	const cutoff = new Date(Date.now() - NEWS_TTL_SECS * 1000).toISOString();

	const cached = await env.DB
		.prepare('SELECT news_json FROM cached_symbol_news WHERE symbol = ? AND updated_at > ?')
		.bind(sym, cutoff)
		.first<{ news_json: string }>()
		.catch(() => null);
	if (cached) {
		try {
			const parsed = JSON.parse(cached.news_json);
			background(kvPut(env, kvKey, parsed, NEWS_TTL_SECS).catch(() => {}));
			return Response.json(parsed, { headers: { 'Cache-Control': EDGE_CACHE } });
		} catch {}
	}

	// Yahoo-first: real article thumbnails (Yahoo item shape). The BFF client
	// (`loadSymbolNews`) detects the shape per item and normalizes with
	// `normalizeYahoo`, which picks the thumbnail resolutions. No Finnhub
	// budget consumed.
	const yahoo = await fetchYahooSymbolNews(sym, 10);
	if (yahoo.length > 0) {
		background(
			env.DB
				.prepare(
					`INSERT INTO cached_symbol_news (symbol, news_json, updated_at) VALUES (?, ?, ?)
				ON CONFLICT(symbol) DO UPDATE SET news_json = excluded.news_json, updated_at = excluded.updated_at`
				)
				.bind(sym, JSON.stringify(yahoo), new Date().toISOString())
				.run()
				.catch(() => {})
		);
		background(kvPut(env, kvKey, yahoo, NEWS_TTL_SECS).catch(() => {}));
		return Response.json(yahoo, { headers: { 'Cache-Control': EDGE_CACHE } });
	}

	// Fallback: Finnhub company-news (logo-only images for Yahoo-syndicated
	// items — the client strips those and shows the neutral icon).
	const today = new Date();
	const from = new Date(today.getTime() - 3 * 24 * 60 * 60 * 1000);
	const fmt = (d: Date) => d.toISOString().slice(0, 10);

	const items = await withBudget(env, async (): Promise<NewsItem[] | null> => {
		const res = await fetch(
			`${FINNHUB_BASE}/company-news?symbol=${encodeURIComponent(sym)}&from=${fmt(from)}&to=${fmt(today)}&token=${env.FINNHUB_API_KEY}`,
			{ signal: AbortSignal.timeout(8000) }
		);
		if (!res.ok) return null;
		const raw = await res.json();
		if (!Array.isArray(raw)) return null;
		return raw.slice(0, 10).map((n: any) => ({
			headline: n.headline || '',
			source: n.source || '',
			url: n.url || '',
			image: n.image || '',
			datetime: n.datetime ?? null,
			summary: n.summary || '',
			related: sym,
		}));
	}, 1_500);

	if (!items || items.length === 0) {
		const stale = await env.DB
			.prepare('SELECT news_json FROM cached_symbol_news WHERE symbol = ?')
			.bind(sym)
			.first<{ news_json: string }>()
			.catch(() => null);
		if (stale) {
			try {
				return Response.json(JSON.parse(stale.news_json));
			} catch {}
		}
		return Response.json([]);
	}

	background(
		env.DB
			.prepare(
				`INSERT INTO cached_symbol_news (symbol, news_json, updated_at) VALUES (?, ?, ?)
			ON CONFLICT(symbol) DO UPDATE SET news_json = excluded.news_json, updated_at = excluded.updated_at`
			)
			.bind(sym, JSON.stringify(items), new Date().toISOString())
			.run()
			.catch(() => {})
	);
	background(kvPut(env, kvKey, items, NEWS_TTL_SECS).catch(() => {}));

	return Response.json(items, { headers: { 'Cache-Control': EDGE_CACHE } });
}
