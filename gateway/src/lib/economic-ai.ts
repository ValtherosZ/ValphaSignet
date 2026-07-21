/**
 * AI market-impact analysis for economic calendar events.
 *
 * Thin wrapper over the shared OpenRouter client (`lib/openrouter.ts`): the
 * fetch/retry/extraction logic that used to live here is now shared with the
 * stock-news analyzer in `routes/alert-check.ts:getNemotronInsight`, with a
 * model fallback chain for resilience. This file owns only the macroeconomic
 * prompt designed for scheduled events (CPI, rate decisions, speeches, trade
 * balance, etc.).
 */
import type { Env } from '../env';
import type { EconomicEvent } from '../providers/forex-factory';
import { callOpenRouter, extractReasoningText } from './openrouter';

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

	const data = await callOpenRouter(env, {
		systemPrompt,
		userPrompt,
		xTitle: 'ValphaSignet Economic Calendar',
		timeoutMs: 15_000
	});
	if (!data) return null;
	return extractReasoningText(data);
}
