/**
 * AI chat backend — Vercel AI Gateway via the OpenAI-compatible endpoint.
 *
 * Model: `inclusionai/ling-3.0-flash-fin` (InclusionAI's finance-tuned MoE,
 * free on the gateway; ~110 tok/s p50, 256K context — see the gateway's
 * /endpoints metrics). Chat runs as a SvelteKit server route on Vercel, so
 * gateway calls stay in-network.
 *
 * Reuses `@langchain/openai` (already a dependency) with the same
 * `configuration.baseURL` pattern as `gateway/src/lib/ai.ts` — pointed at the
 * AI Gateway instead of OpenRouter. Portfolio-awareness comes from embedding
 * the user's open positions + watchlist into the system prompt; both reads
 * degrade to an empty context on failure so a Supabase hiccup can never
 * blank out the chat (same philosophy as `structuredInsight`).
 */
import { ChatOpenAI } from '@langchain/openai';
import { env } from '$env/dynamic/private';
import { getActiveAssets } from '$lib/db/assets';
import { getWatchlist } from '$lib/db/watchlist';

export const AI_CHAT_MODEL = 'inclusionai/ling-3.0-flash-fin';
const AI_GATEWAY_BASE_URL = 'https://ai-gateway.vercel.sh/v1';

const MAX_POSITIONS_IN_PROMPT = 20;
const MAX_WATCHLIST_IN_PROMPT = 15;

/** True when the gateway key is present — the route 503s without it. */
export function aiGatewayConfigured(): boolean {
	return !!env.AI_GATEWAY_API_KEY;
}

/** A ChatOpenAI pointed at the AI Gateway. Callers own streaming + aborts. */
export function buildChatModel(): ChatOpenAI {
	return new ChatOpenAI({
		model: AI_CHAT_MODEL,
		apiKey: env.AI_GATEWAY_API_KEY,
		temperature: 0.3,
		maxTokens: 800,
		timeout: 30_000,
		// Ling 3.0 Flash is a reasoning-capable model — cap the chain-of-thought
		// depth so it can't eat the answer's max_tokens (same defense as the
		// gateway's `openrouter.ts` reasoning budget). NOTE: the gateway rejects
		// `effort` + `max_tokens` together — effort alone is the valid form.
		modelKwargs: {
			reasoning: { effort: 'low' },
			// Free-model fallback chain (gateway-level failover — verified at
			// /docs/ai-gateway/models-and-providers/model-fallbacks). Every model
			// here is $0/token with its OWN throttle bucket, so when the primary
			// hits Vercel's free-tier RPM cap the gateway silently retries down
			// this list and the user never sees an error:
			//   ② ling-fin-free — same provider, separate free pool (~1.7s/answer)
			//   ③ minimax-m2.7-free — fastest measured fallback (~1.2s)
			//   ④ laguna-s-2.1-free — cross-provider emergency (75 tok/s)
			//   ⑤ minimax-m3-free — strong but slow reasoning; last resort only
			models: [
				'inclusionai/ling-3.0-flash-fin-free',
				'minimax/minimax-m2.7-free',
				'poolside/laguna-s-2.1-free',
				'minimax/minimax-m3-free'
			]
		},
		configuration: { baseURL: AI_GATEWAY_BASE_URL }
	});
}

/**
 * Portfolio-aware system prompt: open positions (symbol, type, size, avg
 * cost, stops) + watchlist symbols, capped to bound prompt tokens. PII-free
 * by construction — only market data the user already sees in their own UI.
 */
export async function buildSystemPrompt(userId: string): Promise<string> {
	const [assets, watchlist] = await Promise.all([
		getActiveAssets(userId).catch((e) => {
			console.error('[chat] assets read failed (degrading context):', e instanceof Error ? e.message : e);
			return [];
		}),
		getWatchlist(userId).catch((e) => {
			console.error('[chat] watchlist read failed (degrading context):', e instanceof Error ? e.message : e);
			return [];
		})
	]);

	const lines: string[] = [
		'You are ValphaSignet AI, a concise financial assistant inside the ValphaSignet portfolio app.',
		'Reply in the language the user writes in.',
		'Be concrete and quantitative when data allows; use hedged language for predictions; never guarantee outcomes.',
		'You are NOT a licensed advisor — treat every answer as educational, never as personalized financial advice.',
		'Keep answers under ~200 words unless the user asks for depth.'
	];

	if (assets.length > 0) {
		const positionLines = assets
			.slice(0, MAX_POSITIONS_IN_PROMPT)
			.map(
				(a) =>
					`- ${a.symbol}${a.name ? ` (${a.name})` : ''} [${a.asset_type}] qty ${a.quantity}, avg cost ${a.average_cost}` +
					(a.stop_loss != null ? `, stop ${a.stop_loss}` : '') +
					(a.take_profit != null ? `, target ${a.take_profit}` : '')
			);
		lines.push('', 'The user currently holds these open positions:');
		lines.push(...positionLines);
		if (assets.length > MAX_POSITIONS_IN_PROMPT) {
			lines.push(`(+${assets.length - MAX_POSITIONS_IN_PROMPT} more positions omitted)`);
		}
	}

	if (watchlist.length > 0) {
		const watchLines = watchlist
			.slice(0, MAX_WATCHLIST_IN_PROMPT)
			.map((w) => `- ${w.symbol}${w.name ? ` (${w.name})` : ''}${w.notes ? ` — notes: ${w.notes}` : ''}`);
		lines.push('', 'The user is watching:');
		lines.push(...watchLines);
	}

	if (assets.length === 0 && watchlist.length === 0) {
		lines.push('', 'The user has no open positions or watchlist entries visible yet.');
	}

	return lines.join('\n');
}
