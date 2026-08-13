/**
 * `GET /earnings-insight?symbol=NVDA` — AI earnings preview via Llama 3.3 70B.
 *
 * Generates a 1-sentence preview of what investors should watch for an
 * upcoming earnings report. Cached per symbol per day in D1.
 */
import type { Env } from '../env';
import { getCachedInsight, cacheInsight } from '../lib/ai-cache';

const MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const TTL_SECS = 86400;

export async function handleEarningsInsight(env: Env, search: URLSearchParams): Promise<Response> {
	const symbol = (search.get('symbol') || '').toUpperCase().trim();
	if (!/^[A-Z0-9.-]{1,10}$/.test(symbol)) {
		// Reject empty / overlong / non-ticker input before it reaches the LLM
		// (prompt-injection + cost-amplification guard).
		return Response.json({ insight: null, symbol: '' });
	}

	const today = new Date().toISOString().slice(0, 10);
	const cacheKey = `earnings:${symbol}:${today}`;

	const cached = await getCachedInsight(env, cacheKey, 'llama', TTL_SECS).catch(() => null);
	if (cached) {
		return Response.json({ insight: cached.insight, symbol });
	}

	const systemPrompt = `You are a financial analyst. Write a 1-sentence earnings preview for ${symbol}. Focus on what investors should watch: key metrics, consensus expectations, or recent catalysts. Max 20 words. Use hedged language. No preamble.`;

	const userPrompt = `${symbol} reports earnings today. What should investors watch for?`;

	let insight: string | null = null;

	try {
		let attempt = 0;
		for (;;) {
			try {
				const res = await env.AI.run(MODEL, {
					messages: [
						{ role: 'system', content: systemPrompt },
						{ role: 'user', content: userPrompt }
					],
					max_tokens: 80,
					temperature: 0.3
				}) as { response?: string };
				insight = res.response?.trim() || null;
				break;
			} catch (e) {
				if (++attempt > 1) throw e;
				await new Promise((r) => setTimeout(r, 1000));
			}
		}
	} catch (e) {
		console.error(`[earnings-insight] AI failed for ${symbol}:`, e);
	}

	if (insight) {
		if (insight.length > 200) insight = insight.slice(0, 197) + '...';
		await cacheInsight(env, cacheKey, 'llama', insight).catch(() => {});
		console.log(`[earnings-insight] generated for ${symbol}: ${insight.slice(0, 60)}...`);
	}

	return Response.json({ insight, symbol });
}
