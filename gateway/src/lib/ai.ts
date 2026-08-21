/**
 * LangChain-powered AI insights (Phase A+B of the AI upgrade).
 *
 * Replaces the hand-rolled "prompt → regex-extract 'Draft:/Final:'" path in
 * `openrouter.ts` with `ChatOpenAI` pointed at OpenRouter and
 * `.withStructuredOutput(zodSchema)` — the model returns typed
 * `{insight, sentiment, confidence}` JSON instead of prose we regex apart.
 *
 * Resilience contract: `structuredInsight()` NEVER throws. If the LangChain
 * path fails (free-tier models' tool-calling is flaky, key missing, timeout),
 * it silently falls back to the battle-tested legacy client
 * (`callOpenRouter` + `extractReasoningText`), so insight generation cannot
 * regress. Sentiment/confidence are simply absent on the fallback path.
 *
 * Model chain (withFallbacks): Nemotron nano (primary, best financial prose)
 * → gpt-oss-20b (different provider, outage hedge) — same chain the legacy
 * client uses.
 */
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
import type { Env } from '../env';
import { callOpenRouter, extractReasoningText } from './openrouter';
import { incrAiMetric, alertIfFallbackSpike } from './ai-metrics';

const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

export const InsightSchema = z.object({
	insight: z.string().max(300).describe('The insight, 20-30 words, hedged language'),
	sentiment: z
		.enum(['bullish', 'bearish', 'neutral'])
		.describe('Direction this news implies for the stock/currency'),
	confidence: z
		.number().min(0).max(1)
		.describe('How confidently the headlines explain the move, 0-1')
});
export type Insight = z.infer<typeof InsightSchema>;

export interface InsightResult {
	insight: string;
	sentiment?: Insight['sentiment'];
	confidence?: number;
	/** true when the legacy plain-text path produced this (no sentiment). */
	degraded?: boolean;
}

interface InsightOpts {
	system: string;
	user: string;
	xTitle: string;
	timeoutMs?: number;
}

function buildModel(env: Env, model: string, opts: InsightOpts): ChatOpenAI {
	return new ChatOpenAI({
		model,
		apiKey: env.OPENROUTER_API_KEY,
		temperature: 0.2,
		maxTokens: 600,
		timeout: opts.timeoutMs ?? 12_000,
		configuration: {
			baseURL: OPENROUTER_BASE_URL,
			defaultHeaders: {
				'HTTP-Referer': 'https://valphasignet.xyz',
				'X-Title': opts.xTitle
			}
		}
	});
}

/**
 * Generate a structured insight. LangChain path first (Nemotron → gpt-oss
 * fallbacks, Zod-validated output); legacy client as the safety net.
 * Returns null only when BOTH paths fail to produce any text.
 */
export async function structuredInsight(
	env: Env,
	opts: InsightOpts
): Promise<InsightResult | null> {
	// --- LangChain structured path -------------------------------------------
	if (env.OPENROUTER_API_KEY) {
		try {
			const structured = (model: string) =>
				buildModel(env, model, opts).withStructuredOutput(InsightSchema, {
					name: 'record_insight'
				});
			const chain = structured('nvidia/nemotron-nano-9b-v2:free').withFallbacks({
				fallbacks: [structured('openai/gpt-oss-20b:free')]
			});

			const out = (await chain.invoke([
				{ role: 'system', content: opts.system },
				{ role: 'user', content: opts.user }
			])) as Insight;

			if (out?.insight) {
				void incrAiMetric(env, 'structured_ok');
				const insight = out.insight.length > 200 ? out.insight.slice(0, 197) + '...' : out.insight;
				return {
					insight,
					sentiment: out.sentiment,
					confidence: typeof out.confidence === 'number' ? out.confidence : undefined
				};
			}
		} catch (e) {
			console.error('[ai] structured path failed, falling back to legacy:', e instanceof Error ? e.message : e);
			void incrAiMetric(env, 'structured_fallback').then(() => alertIfFallbackSpike(env));
		}
	}

	// --- Legacy fallback (plain text, regex-extracted) ------------------------
	try {
		const data = await callOpenRouter(env, {
			systemPrompt: opts.system,
			userPrompt: opts.user,
			xTitle: opts.xTitle,
			timeoutMs: opts.timeoutMs
		});
		const text = data ? extractReasoningText(data) : null;
		if (text) return { insight: text, degraded: true };
	} catch {
		/* both paths dead */
	}
	void incrAiMetric(env, 'structured_dead');
	return null;
}
