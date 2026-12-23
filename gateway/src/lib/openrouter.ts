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
import * as Sentry from '@sentry/cloudflare';

/**
 * Report a failure to Sentry, not only to the console. These failures were
 * console-only, so a model that was down or deprecated for a day simply
 * looked like "no insights today". The flush is explicit because most calls
 * run inside cron / waitUntil chains, where the SDK does not flush on its own.
 */
function report(message: string, error?: unknown): void {
	try {
		Sentry.withScope((scope) => {
			scope.setTag('layer', 'openrouter');
			if (error !== undefined) Sentry.captureException(error);
			else Sentry.captureMessage(message, 'warning');
		});
		void Sentry.flush(5_000);
	} catch {
		/* telemetry only */
	}
}

/**
 * Models tried in order. Primary is Nemotron 3 Super (structured_outputs +
 * tools + response_format, best financial prose); fallback is Nemotron 3.5
 * Lightning (newer gen, tools-capable) so a primary deprecation or
 * NVIDIA-route failure doesn't blank out every AI insight.
 *
 * Deprecation history — free models churn constantly, verify against
 * `GET https://openrouter.ai/api/v1/models` before changing:
 *   - `meta-llama/llama-3.1-8b-instruct:free`   (removed, 404s)
 *   - `nvidia/nemotron-nano-9b-v2:free`         (removed ~2026-09, 404s)
 *   - `openai/gpt-oss-20b:free`                 (removed ~2026-09, 404s)
 * The last two dying together left ZERO working models and every AI insight
 * fell through to `structured_dead` (see `ai-metrics.ts`).
 */
export const OPENROUTER_MODELS = [
	'nvidia/nemotron-3-super-120b-a12b:free',
	'nvidia/nemotron-3.5-lightning:free'
];

/**
 * Substrings that identify reasoning models on OpenRouter. These spend tokens
 * on chain-of-thought before the answer and need a separate `reasoning` budget
 * (see `callOpenRouter`) — otherwise a small `max_tokens` gets consumed by the
 * reasoning and the final `content` comes back empty. Both models in the chain
 * (Nemotron + gpt-oss) are reasoning models, so this matches both.
 */
const REASONING_MODEL_HINTS = ['nemotron', 'gpt-oss', 'deepseek-r1', 'qwq'];
function isReasoningModel(model: string): boolean {
	const m = model.toLowerCase();
	return REASONING_MODEL_HINTS.some((h) => m.includes(h));
}

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

export interface OpenRouterOpts {
	systemPrompt: string;
	userPrompt: string;
	maxTokens?: number;
	temperature?: number;
	timeoutMs?: number;
	/** `X-Title` identifies the caller in OpenRouter dashboards/logs. */
	xTitle: string;
	/** Reasoning depth for reasoning models (default 'low'). Ignored for non-reasoning. */
	reasoningEffort?: 'low' | 'medium' | 'high';
	/** Hard cap on reasoning tokens for reasoning models (default 800). */
	reasoningMaxTokens?: number;
}

/**
 * Call OpenRouter with the model fallback chain + a single transient retry.
 * Returns the raw completion JSON (feed to `extractReasoningText`), or `null`
 * if the key is missing or every model failed.
 */
export async function callOpenRouter(env: Env, opts: OpenRouterOpts): Promise<any | null> {
	if (!env.OPENROUTER_API_KEY) return null;
	const maxTokens = opts.maxTokens ?? 600;
	const temperature = opts.temperature ?? 0.2;
	const timeoutMs = opts.timeoutMs ?? 10_000;
	const reasoningEffort = opts.reasoningEffort ?? 'low';
	const reasoningMaxTokens = opts.reasoningMaxTokens ?? 800;

	for (const model of OPENROUTER_MODELS) {
		try {
			let data: any;
			let attempt = 0;
			for (;;) {
				// Build the request body. Reasoning models get a separate
				// `reasoning` budget so chain-of-thought can't consume the
				// answer's `max_tokens` (which previously left `content`
				// empty). Non-reasoning models (Llama 3.1 8B) ignore it.
				const body: Record<string, unknown> = {
					model,
					messages: [
						{ role: 'system', content: opts.systemPrompt },
						{ role: 'user', content: opts.userPrompt }
					],
					max_tokens: maxTokens,
					temperature
				};
				if (isReasoningModel(model)) {
					body.reasoning = { effort: reasoningEffort, max_tokens: reasoningMaxTokens };
				}
				const res = await fetch(OPENROUTER_ENDPOINT, {
					method: 'POST',
					headers: {
						Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
						'Content-Type': 'application/json',
						'HTTP-Referer': 'https://valphasignet.xyz',
						'X-Title': opts.xTitle
					},
					body: JSON.stringify(body),
					signal: AbortSignal.timeout(timeoutMs)
				});
				if (res.ok) {
					data = await res.json();
					// Empty-content guard: a 200 with neither `content` nor
					// `reasoning` (observed on Nemotron) would silently blank
					// every AI insight. Treat it as a failed model so the
					// chain falls through to the next one instead of returning
					// an unusable completion.
					if (!extractReasoningText(data)) {
						console.error(
							`[openrouter:${model}] 200 with empty content/reasoning — trying next model`
						);
						report(`[openrouter:${model}] 200 with empty content/reasoning — trying next model`);
						data = undefined;
					}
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
				const detail = (await res.text().catch(() => '')).slice(0, 200);
				console.error(`[openrouter:${model}] ${res.status}: ${detail}`);
				report(`[openrouter:${model}] ${res.status}: ${detail}`);
				break;
			}
			if (data) return data;
		} catch (e) {
			console.error(`[openrouter:${model}] threw:`, e);
			report(`[openrouter:${model}] threw`, e);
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
			// Prefer the last meaningful line; if every line is short (<=20 chars),
			// fall back to the raw reasoning rather than dropping the insight.
			text = lines.length > 0 ? lines[lines.length - 1] : reasoning;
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
