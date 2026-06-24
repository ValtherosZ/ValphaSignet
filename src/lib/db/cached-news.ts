// @ts-nocheck — supabase-js v2 type inference requires index signatures on Row interfaces (see cached-quotes.ts)
import { supabaseAdmin } from './supabase-client';
import { POLL } from '@/lib/config/polling';

export interface CachedNewsRow {
	category: string;
	items: Record<string, unknown>[];
	updated_at: string;
}

// In-process cache so hot requests skip the DB read entirely (same pattern as cached-quotes).
let memoryCache: { category: string; items: Record<string, unknown>[]; ts: number } | null = null;

export async function getCachedNews(
	category = 'general',
	ttlMs = POLL.news
): Promise<Record<string, unknown>[] | null> {
	if (memoryCache && memoryCache.category === category && Date.now() - memoryCache.ts < ttlMs) {
		return memoryCache.items;
	}

	const cutoff = new Date(Date.now() - ttlMs).toISOString();
	const { data, error } = await supabaseAdmin
		.from('cached_news')
		.select('*')
		.eq('category', category)
		.gt('updated_at', cutoff)
		.maybeSingle();

	if (error) {
		console.error('[cached-news] read error:', error.message);
		return null;
	}
	if (!data) return null;

	const items = (data as CachedNewsRow).items ?? [];
	memoryCache = { category, items, ts: Date.now() };
	return items;
}

export async function upsertCachedNews(
	category: string,
	items: Record<string, unknown>[]
): Promise<void> {
	const { error } = await supabaseAdmin
		.from('cached_news')
		.upsert({ category, items, updated_at: new Date().toISOString() }, { onConflict: 'category' });
	if (error) console.error('[cached-news] upsert error:', error.message);
	memoryCache = { category, items, ts: Date.now() };
}
