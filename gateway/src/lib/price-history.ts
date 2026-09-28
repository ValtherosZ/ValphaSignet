/**
 * Writes cached D1 quotes into Supabase `price_history` so sparkline charts
 * have live data. Called every 5 minutes during market hours from the cron
 * handler — this is the missing write path that `insertPriceHistory()`
 * (in `src/lib/db/market-data.ts`) was supposed to serve but nobody called.
 */
import type { Env } from '../env';
import { readAllCachedQuotes } from '../db';
import { isMarketOpen } from '../market-hours';
import { captureCron } from './cron-telemetry';

const SUPABASE_TIMEOUT = 8_000;

export async function recordPricesToSupabase(env: Env): Promise<void> {
	if (!isMarketOpen()) return;
	if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) return;

	const cutoff = new Date(Date.now() - 10 * 60_000).toISOString();
	const quotes = await readAllCachedQuotes(env.DB, cutoff).catch(() => []);
	if (quotes.length === 0) return;

	const rows = quotes.map((q) => ({
		symbol: q.symbol,
		price: q.price,
		open_price: q.open,
		high_price: q.high,
		low_price: q.low
	}));

	try {
		const res = await fetch(`${env.SUPABASE_URL}/rest/v1/price_history`, {
			method: 'POST',
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
				'Content-Type': 'application/json',
				Prefer: 'return=minimal'
			},
			body: JSON.stringify(rows),
			signal: AbortSignal.timeout(SUPABASE_TIMEOUT)
		});
		// res.ok WAS skipped entirely: a 4xx/5xx (rotated key, schema drift)
		// resolved silently and sparklines could stop for days with zero
		// trace. Fail loudly now — the cron tick keeps running either way.
		if (!res.ok) {
			const detail = await res.text().catch(() => '');
			throw new Error(`price_history POST → ${res.status}: ${detail.slice(0, 200)}`);
		}
	} catch (e) {
		console.error('[price-history] write failed:', e instanceof Error ? e.message : e);
		captureCron('record-prices', e);
	}
}
