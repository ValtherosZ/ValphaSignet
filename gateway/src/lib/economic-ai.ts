/**
 * AI market-impact analysis for economic calendar events.
 *
 * LangChain structured path (`lib/ai.ts`) with the legacy plain-text client
 * as automatic fallback. This file owns only the macroeconomic prompt
 * designed for scheduled events (CPI, rate decisions, speeches, trade
 * balance, etc.).
 */
import type { Env } from '../env';
import type { EconomicEvent } from '../providers/forex-factory';
import { structuredInsight } from './ai';

/**
 * Generate a 20-30 word English market impact prediction for an economic event.
 * Returns `null` if the key is missing or every model failed.
 */
export async function analyzeEconomicImpact(
	env: Env,
	event: EconomicEvent
): Promise<string | null> {
	const systemPrompt = `You are a macroeconomic analyst. Predict the market impact in 20-30 words, English. Use hedged language.`;

	const fc = event.forecast || 'N/A';
	const prev = event.previous || 'N/A';
	const userPrompt = `${event.currency} — ${event.title} (${event.impact} Impact). Forecast: ${fc}. Previous: ${prev}.`;

	const result = await structuredInsight(env, {
		system: systemPrompt,
		user: userPrompt,
		xTitle: 'ValphaSignet Economic Calendar',
		timeoutMs: 15_000
	});
	return result?.insight ?? null;
}
