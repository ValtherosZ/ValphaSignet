/**
 * `GET /analyst-insight?symbol=AAPL&ctx=...` — AI read on analyst ratings
 * via OpenRouter (Nemotron → gpt-oss fallback chain).
 *
 * The BFF assembles the context (latest + prior-month consensus, and the
 * day's close stats when the market is closed) and passes it urlencoded in
 * `ctx` — the gateway stays a stateless AI caller. Cached per symbol per
 * UTC day in D1.
 */
import type { Env } from '../env';
import { getCachedInsight, cacheInsight } from '../lib/ai-cache';
import { callOpenRouter, extractReasoningText } from '../lib/openrouter';
import { kvGet, kvPut } from '../lib/kv-cache';

const TTL_SECS = 86400;

/** Short stable hash of the prompt context, used to scope cache keys. */
async function ctxTag(ctx: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ctx));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function handleAnalystInsight(env: Env, search: URLSearchParams): Promise<Response> {
	const symbol = (search.get('symbol') || '').toUpperCase().trim();
	if (!/^[A-Z0-9.-]{1,10}$/.test(symbol)) {
		return Response.json({ insight: null, symbol: '' });
	}
	const ctx = (search.get('ctx') || '').slice(0, 1200);

	const today = new Date().toISOString().slice(0, 10);
	// Scope the shared cache to the exact context. `ctx` is caller-supplied
	// text that goes into the prompt verbatim; keyed by symbol and day only,
	// one caller's text decided what every other user read for the rest of
	// the day. A context hash makes each distinct prompt its own entry.
	const ctxHash = (await ctxTag(ctx)).slice(0, 16);
	const cacheKey = `analyst:${symbol}:${today}:${ctxHash}`;

	// API_CACHE front layer (6h) in front of D1.
	const kvKey = `analyst-kv:${symbol}:${today}:${ctxHash}`;
	const kvInsight = await kvGet<string>(env, kvKey);
	if (kvInsight) return Response.json({ insight: kvInsight, symbol });

	const cached = await getCachedInsight(env, cacheKey, 'openrouter', TTL_SECS).catch(() => null);
	if (cached) {
		await kvPut(env, kvKey, cached.insight, 21600).catch(() => {});
		return Response.json({ insight: cached.insight, symbol });
	}

	const systemPrompt = `You are a financial analyst. In 1-2 sentences, summarize the analyst-rating picture for this stock, highlighting what changed month-over-month and (if day stats are given) how today's close relates. Hedged language, no preamble, max 60 words.`;

	let insight: string | null = null;
	try {
		const res = await callOpenRouter(env, {
			systemPrompt,
			userPrompt: `Symbol: ${symbol}. Context: ${ctx || 'no rating data available'}`,
			maxTokens: 160,
			temperature: 0.3,
			xTitle: 'valphasignet-analyst-insight'
		});
		// callOpenRouter returns the raw chat-completion JSON; the text lives at
		// choices[0].message.content (or a reasoning field). The old extraction
		// read `.content`/`.response` off the completion itself, so it was
		// always null: the insight never rendered and was never cached.
		const raw = typeof res === 'string' ? res : extractReasoningText(res);
		insight = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
	} catch (e) {
		console.error(`[analyst-insight] AI failed for ${symbol}:`, e);
	}

	if (insight) {
		if (insight.length > 400) insight = insight.slice(0, 397) + '...';
		await cacheInsight(env, cacheKey, 'openrouter', insight).catch(() => {});
		await kvPut(env, kvKey, insight, 21600).catch(() => {});
		console.log(`[analyst-insight] generated for ${symbol}: ${insight.slice(0, 60)}...`);
	}

	return Response.json({ insight, symbol });
}
