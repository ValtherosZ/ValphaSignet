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

	const systemPrompt = `You are a macroeconomic analyst. Predict the market impact in 20-30 words, English. Use hedged language.`;

	const fc = event.forecast || 'N/A';
	const prev = event.previous || 'N/A';
	const userPrompt = `${event.currency} — ${event.title} (${event.impact} Impact). Forecast: ${fc}. Previous: ${prev}.`;

	try {
		let data: any;
		let attempt = 0;
		for (;;) {
			const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
				method: 'POST',
				headers: {
					Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
					'Content-Type': 'application/json',
					'HTTP-Referer': 'https://valphasignet.xyz',
					'X-Title': 'ValphaSignet Economic Calendar'
				},
				body: JSON.stringify({
					model: 'nvidia/nemotron-nano-9b-v2:free',
					messages: [
						{ role: 'system', content: systemPrompt },
						{ role: 'user', content: userPrompt }
					],
					max_tokens: 300,
					temperature: 0.2
				}),
				signal: AbortSignal.timeout(15_000)
			});

			if (res.ok) {
				data = await res.json();
				break;
			}
			if ((res.status === 429 || res.status === 503) && attempt < 1) {
				attempt++;
				await new Promise((r) => setTimeout(r, 1000));
				continue;
			}
			console.error(`[economic-ai] ${res.status}: ${await res.text().catch(() => '')}`);
			return null;
		}
		let text: string | undefined = data?.choices?.[0]?.message?.content?.trim();
		// Reasoning models (gpt-oss) may put the answer in `reasoning` field
		// with `content` null. Extract the last meaningful sentence.
		if (!text) {
			const reasoning: string | undefined = data?.choices?.[0]?.message?.reasoning?.trim();
			if (reasoning) {
				const lines = reasoning.split('\n').map((l) => l.trim()).filter((l) => l.length > 20);
				text = lines[lines.length - 1];
			}
		}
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
