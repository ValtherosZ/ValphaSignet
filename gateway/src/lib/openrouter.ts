/**
 * Shared OpenRouter client for the alert/AI pipelines.
 *
 * Two responsibilities previously duplicated between
 * `routes/alert-check.ts:getNemotronInsight` (stock news insights) and
 * `lib/economic-ai.ts:analyzeEconomicImpact` (economic-event analysis):
 *
 *   1. `callOpenRouter` — POST /chat/completions with the standard header
 *      set, a transient (429/503) single-retry, and a **model fallback
 *      chain**. Free-tier models on OpenRouter can deprecate or rate-limit
 *      without notice; the chain keeps insight generation working when the
 *      primary 404s, rather than failing the whole alert.
 *   2. `extractReasoningText` — normalize a completion into a single clean
 *      insight string. Reasoning models (Nemotron, gpt-oss) often stash the
 *      answer in `reasoning` (with `content` null) and/or prepend
 *      chain-of-thought to `content`; this pulls out the final answer and
 *      truncates to 200 chars for LINE Flex / notification bodies.
 */
import type { Env } from '../env';

/**
 * Models tried in order. Primary is Nemotron (best quality for financial
 * news); fallback is Llama 3.1 8B (stable, broadly available free model) so a
 * primary deprecation doesn't blank out every AI insight.
 */
const OPENROUTER_MODELS = [
	'nvidia/nemotron-nano-9b-v2:free',
	'meta-llama/llama-3.1-8b-instruct:free'
];

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

export interface OpenRouterOpts {
	systemPrompt: string;
	userPrompt: string;
	maxTokens?: number;
	temperature?: number;
	timeoutMs?: number;
	/** `X-Title` identifies the caller in OpenRouter dashboards/logs. */
	xTitle: string;
}

/**
 * Call OpenRouter with the model fallback chain + a single transient retry.
 * Returns the raw completion JSON (feed to `extractReasoningText`), or `null`
 * if the key is missing or every model failed.
 */
export async function callOpenRouter(env: Env, opts: OpenRouterOpts): Promise<any | null> {
	if (!env.OPENROUTER_API_KEY) return null;
	const maxTokens = opts.maxTokens ?? 300;
	const temperature = opts.temperature ?? 0.2;
	const timeoutMs = opts.timeoutMs ?? 10_000;

	for (const model of OPENROUTER_MODELS) {
		try {
			let data: any;
			let attempt = 0;
			for (;;) {
				const res = await fetch(OPENROUTER_ENDPOINT, {
					method: 'POST',
					headers: {
						Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
						'Content-Type': 'application/json',
						'HTTP-Referer': 'https://valphasignet.xyz',
						'X-Title': opts.xTitle
					},
					body: JSON.stringify({
						model,
						messages: [
							{ role: 'system', content: opts.systemPrompt },
							{ role: 'user', content: opts.userPrompt }
						],
						max_tokens: maxTokens,
						temperature
					}),
					signal: AbortSignal.timeout(timeoutMs)
				});
				if (res.ok) {
					data = await res.json();
					break;
				}
				// Transient throttle/capacity — one retry on the same model.
				if ((res.status === 429 || res.status === 503) && attempt < 1) {
					attempt++;
					await new Promise((r) => setTimeout(r, 1000));
					continue;
				}
				// Hard failure for this model (404 deprecation, 401, 4xx) —
				// log and try the next model in the chain.
				console.error(
					`[openrouter:${model}] ${res.status}: ${await res.text().catch(() => '')}`
				);
				break;
			}
			if (data) return data;
		} catch (e) {
			console.error(`[openrouter:${model}] threw:`, e);
		}
	}
	return null;
}

/**
 * Extract a clean insight string from an OpenRouter chat completion.
 *
 * Handles two reasoning-model quirks:
 *   - answer in `reasoning` with `content` null → take the last meaningful
 *     (len > 20) line of the reasoning;
 *   - chain-of-thought prepended to `content` → prefer a
 *     "Draft:/Final:/Answer:/Response:/Insight:/Impact:" marker, else take
 *     the last non-empty line.
 *
 * Returns `null` if no text could be extracted. Truncates to 200 chars.
 */
export function extractReasoningText(data: any): string | null {
	let text: string | undefined = data?.choices?.[0]?.message?.content?.trim();
	if (!text) {
		const reasoning: string | undefined = data?.choices?.[0]?.message?.reasoning?.trim();
		if (reasoning) {
			const lines = reasoning.split('\n').map((l) => l.trim()).filter((l) => l.length > 20);
			text = lines[lines.length - 1];
		}
	}
	if (!text) return null;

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
}
