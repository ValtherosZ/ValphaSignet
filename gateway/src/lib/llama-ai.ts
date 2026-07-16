/**
 * Workers AI (Llama 3.3 70B fp8-fast) — fast insight generation for in-app + email.
 *
 * This is the "fast path" (~1-2s, edge-native, no cold load) that generates
 * the insight shown in in-app notifications and email alerts. Nemotron via
 * OpenRouter runs separately for higher-quality LINE Flex pushes (see
 * `getNemotronInsight` in alert-check.ts).
 *
 * Model: @cf/meta/llama-3.3-70b-instruct-fp8-fast (instruction-tuned, direct
 * response, no chain-of-thought extraction needed unlike Nemotron).
 */
import type { Env, CachedQuote, NewsItem } from '../env';

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

/**
 * Generate a 20-30 word insight explaining why a stock moved, using
 * provided news headlines as context. Returns `null` on any failure.
 */
export async function getLlamaInsight(
	env: Env,
	symbol: string,
	quote: CachedQuote,
	news: NewsItem[]
): Promise<{ text: string; sources: string; newsCount: number } | null> {
	const related = news.filter(
		(n) =>
			n.related?.toUpperCase().includes(symbol) ||
			n.headline?.toUpperCase().includes(symbol)
	);
	if (related.length === 0) return null;

	const top = related.slice(0, 5);
	const newsCount = related.length;
	const sources = [...new Set(top.map((n) => n.source).filter(Boolean))].join(', ');

	const direction = quote.change_percent >= 0 ? 'up' : 'down';
	const headlines = top
		.map((n, i) => `${i + 1}. "${n.headline}" — ${n.source}`)
		.join('\n');

	const systemPrompt = `You are a financial news analyst. Explain why ${symbol} moved ${direction}. Reference ONLY the provided headlines. Be specific: mention companies, numbers, events. Use hedged language ("likely", "may have"). 20-30 words. No preamble, no reasoning steps.`;

	const userPrompt = `${symbol} moved ${direction} ${Math.abs(quote.change_percent).toFixed(2)}% to $${quote.price.toFixed(2)}.

Recent news headlines:
${headlines}

Write the insight (20-30 words):`;

	try {
		let res: { response?: string };
		let attempt = 0;
		for (;;) {
			try {
				res = await env.AI.run(MODEL, {
					messages: [
						{ role: 'system', content: systemPrompt },
						{ role: 'user', content: userPrompt }
					],
					max_tokens: 200,
					temperature: 0.3
				}) as { response?: string };
				break;
			} catch (e) {
				if (++attempt > 1) throw e;
				await new Promise((r) => setTimeout(r, 1000));
			}
		}

		let text = res.response?.trim();
		if (!text) return null;
		if (text.length > 200) text = text.slice(0, 197) + '...';
		return { text, sources, newsCount };
	} catch (e) {
		console.error('[llama] threw:', e);
		return null;
	}
}

/**
 * Generate a 20-30 word macroeconomic impact prediction for an economic
 * calendar event. Returns `null` on any failure.
 */
export async function analyzeEconomicLlama(
	env: Env,
	event: {
		currency: string;
		title: string;
		impact: string;
		forecast?: string;
		previous?: string;
	}
): Promise<string | null> {
	const systemPrompt = `You are a macroeconomic analyst. Predict the market impact in 20-30 words, English. Use hedged language. No preamble.`;

	const fc = event.forecast || 'N/A';
	const prev = event.previous || 'N/A';
	const userPrompt = `${event.currency} — ${event.title} (${event.impact} Impact). Forecast: ${fc}. Previous: ${prev}.`;

	try {
		let res: { response?: string };
		let attempt = 0;
		for (;;) {
			try {
				res = await env.AI.run(MODEL, {
					messages: [
						{ role: 'system', content: systemPrompt },
						{ role: 'user', content: userPrompt }
					],
					max_tokens: 200,
					temperature: 0.2
				}) as { response?: string };
				break;
			} catch (e) {
				if (++attempt > 1) throw e;
				await new Promise((r) => setTimeout(r, 1000));
			}
		}

		let text = res.response?.trim();
		if (!text) return null;
		if (text.length > 200) text = text.slice(0, 197) + '...';
		return text;
	} catch (e) {
		console.error('[llama-economic] threw:', e);
		return null;
	}
}
