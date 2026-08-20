/**
 * D1-backed AI insight cache.
 *
 * Prevents redundant Llama/Nemotron calls when the same symbol triggers
 * multiple alerts within the cache window. Stock insights use an hourly
 * key (news doesn't change faster than that); economic events use a
 * per-event key with a 7-day TTL.
 */
import type { Env } from '../env';

const STOCK_TTL_SECS = 3600;
const ECONOMIC_TTL_SECS = 7 * 86400;

export interface CachedInsight {
	insight: string;
	sources: string | null;
	newsCount: number;
	/** bullish|bearish|neutral — present only on LangChain structured rows. */
	sentiment?: string | null;
	/** 0..1 — present only on LangChain structured rows. */
	confidence?: number | null;
}

export function stockCacheKey(symbol: string): string {
	const hourBucket = new Date().toISOString().slice(0, 13);
	return `stock:${symbol.toUpperCase()}:${hourBucket}`;
}

export function economicCacheKey(title: string, date: string): string {
	return `economic:${title}:${date.slice(0, 10)}`;
}

export async function getCachedInsight(
	env: Env,
	cacheKey: string,
	model: string,
	ttlSecs: number = STOCK_TTL_SECS
): Promise<CachedInsight | null> {
	const cutoff = new Date(Date.now() - ttlSecs * 1000).toISOString();
	const row = await env.DB
		.prepare(
			'SELECT insight, sources, news_count, sentiment, confidence FROM ai_insights WHERE cache_key = ? AND model = ? AND created_at > ?'
		)
		.bind(cacheKey, model, cutoff)
		.first<{ insight: string; sources: string | null; news_count: number; sentiment: string | null; confidence: number | null }>()
		.catch(() => null);
	if (!row) return null;
	return {
		insight: row.insight,
		sources: row.sources,
		newsCount: row.news_count ?? 0,
		sentiment: row.sentiment,
		confidence: row.confidence
	};
}

export async function cacheInsight(
	env: Env,
	cacheKey: string,
	model: string,
	insight: string,
	sources?: string,
	newsCount?: number,
	sentiment?: string | null,
	confidence?: number | null
): Promise<void> {
	await env.DB
		.prepare(
			`INSERT INTO ai_insights (cache_key, model, insight, sources, news_count, sentiment, confidence, created_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(cache_key, model) DO UPDATE SET
				insight = excluded.insight,
				sources = excluded.sources,
				news_count = excluded.news_count,
				sentiment = excluded.sentiment,
				confidence = excluded.confidence,
				created_at = excluded.created_at`
		)
		.bind(cacheKey, model, insight, sources ?? null, newsCount ?? 0, sentiment ?? null, confidence ?? null, new Date().toISOString())
		.run()
		.catch(() => {});
}
