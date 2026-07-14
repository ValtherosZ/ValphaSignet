/**
 * Writes cached D1 quotes into Supabase `price_history` so sparkline charts
 * have live data. Called every 5 minutes during market hours from the cron
 * handler — this is the missing write path that `insertPriceHistory()`
 * (in `src/lib/db/market-data.ts`) was supposed to serve but nobody called.
 */
import type { Env } from '../env';
import { readAllCachedQuotes } from '../db';
import { isMarketOpen } from '../market-hours';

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
		await fetch(`${env.SUPABASE_URL}/rest/v1/price_history`, {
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
	} catch {
		/* best-effort — don't fail the cron */
	}
}
