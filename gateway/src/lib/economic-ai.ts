/**
 * AI market-impact analysis for economic calendar events.
 *
 * Uses the same OpenRouter pipeline as the stock news analyzer, but with a
 * macroeconomic prompt designed for scheduled events (CPI, rate decisions,
 * speeches, trade balance, etc.).
 */
import type { Env } from '../env';
import type { EconomicEvent } from '../providers/forex-factory';

/**
 * Generate a 20-30 word English market impact prediction for an economic event.
 * Returns `null` if the API key is missing or the request fails.
 */
export async function analyzeEconomicImpact(
	env: Env,
	event: EconomicEvent
): Promise<string | null> {
	if (!env.OPENROUTER_API_KEY) return null;

	const systemPrompt = `You are a macroeconomic analyst. Predict the market impact of an upcoming economic event.
Rules:
1. Consider the Forecast vs Previous values
2. Identify which assets are affected (currencies, gold, equities, bonds, oil)
3. Predict direction (strengthen/weaken, rally/sell-off)
4. 20-30 words, English
5. Use hedged language: "may", "likely", "could"
6. If no forecast/previous, focus on the event's general significance`;

	const fc = event.forecast || 'N/A';
	const prev = event.previous || 'N/A';
	const userPrompt = `${event.currency} — ${event.title} (${event.impact} Impact)
Forecast: ${fc} | Previous: ${prev}

Predict the market impact (20-30 words):`;

	try {
		const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
				'Content-Type': 'application/json',
				'HTTP-Referer': 'https://valphasignet.xyz',
				'X-Title': 'ValphaSignet Economic Calendar'
			},
			body: JSON.stringify({
				model: 'openai/gpt-oss-120b:free',
				messages: [
					{ role: 'system', content: systemPrompt },
					{ role: 'user', content: userPrompt }
				],
				max_tokens: 120,
				temperature: 0.2
			}),
			signal: AbortSignal.timeout(10_000)
		});

		if (!res.ok) {
			console.error(`[economic-ai] ${res.status}: ${await res.text()}`);
			return null;
		}

		const data: any = await res.json();
		let text: string | undefined = data?.choices?.[0]?.message?.content?.trim();
		if (!text) return null;

		// Reasoning models may prepend chain-of-thought — extract the final answer.
		const draftMatch = text.match(/(?:Draft|Final|Answer|Response|Insight|Impact):\s*(.+)/is);
		if (draftMatch) {
			text = draftMatch[1].trim();
		} else if (text.includes('\n')) {
			const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
			const last = lines[lines.length - 1];
			if (last.length > 20 && last.length < text.length) text = last;
		}

		if (text.length > 200) text = text.slice(0, 197) + '...';
		return text;
	} catch (e) {
		console.error('[economic-ai] threw:', e);
		return null;
	}
}
