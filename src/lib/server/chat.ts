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
import { getActiveAssets, getClosedTrades, getWalletSettings } from '$lib/db/assets';
import { getWatchlist } from '$lib/db/watchlist';
import { getActiveAlertRules } from '$lib/db/alert-rules';
import { isMarketOpen } from '$lib/market-hours';

export const AI_CHAT_MODEL = 'inclusionai/ling-3.0-flash-fin';
const AI_GATEWAY_BASE_URL = 'https://ai-gateway.vercel.sh/v1';

const MAX_POSITIONS_IN_PROMPT = 20;
const MAX_WATCHLIST_IN_PROMPT = 15;
const MAX_ALERTS_IN_PROMPT = 8;
const MAX_CLOSED_TRADES_IN_PROMPT = 3;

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
 * Portfolio-aware system prompt: app identity/capabilities/pricing, owner
 * contact, notification how-to, and the user's live context — open positions
 * (symbol, type, size, avg cost, stops), watchlist, cash, recent closed
 * trades, active alerts, tier, market hours, UI language — capped to bound
 * prompt tokens. PII-free by construction — only market data the user
 * already sees in their own UI.
 */
export interface SystemPromptOpts {
	/** Subscription tier ('free' | 'premium' | 'investor') — lets the bot tailor upgrade nudges. */
	tier?: string;
	/** UI language ('en' | 'th') from the language cookie. */
	lang?: string;
}

const SUPPORT_EMAIL_FALLBACK = 'valtherosz@gmail.com';

/**
 * Portfolio-aware system prompt: app identity + capabilities, owner/contact,
 * notification how-to, and the user's live context (positions, watchlist,
 * cash, recent closed trades, active alerts, tier, market hours). Every read
 * degrades to an empty section on failure so a Supabase hiccup can never
 * blank out the chat (same philosophy as `structuredInsight`).
 */
export async function buildSystemPrompt(userId: string, opts: SystemPromptOpts = {}): Promise<string> {
	const supportEmail = env.SUPPORT_EMAIL || SUPPORT_EMAIL_FALLBACK;
	const tier = opts.tier ?? 'free';
	const tierLabel = tier.charAt(0).toUpperCase() + tier.slice(1);

	const [assets, watchlist, wallet, closed, alerts] = await Promise.all([
		getActiveAssets(userId).catch((e) => {
			console.error('[chat] assets read failed (degrading context):', e instanceof Error ? e.message : e);
			return [];
		}),
		getWatchlist(userId).catch((e) => {
			console.error('[chat] watchlist read failed (degrading context):', e instanceof Error ? e.message : e);
			return [];
		}),
		getWalletSettings(userId).catch(() => null),
		getClosedTrades(MAX_CLOSED_TRADES_IN_PROMPT, userId).catch(() => []),
		getActiveAlertRules(userId).catch(() => [])
	]);

	const lines: string[] = [
		'You are ValphaSignet AI — the built-in investor assistant inside ValphaSignet, a portfolio tracking web app (live stock & crypto quotes, candlestick charts, price alerts, watchlist, trade history, analytics, LINE + email notifications).',
		'Reply in the language the user writes in.',
		'Format every answer as clean Markdown: ### small headings for multi-part answers, **bold** for key tickers/numbers, bullet lists, compact tables when comparing, `TICKER` inline code for symbols. Keep answers under ~200 words unless asked for depth.',
		'Be concrete and quantitative when data allows; use hedged language for predictions; never guarantee outcomes.',
		'You are NOT a licensed advisor — treat every answer as educational, never as personalized financial advice.',
		'',
		'## App knowledge (share when users ask how to use ValphaSignet)',
		'- Plans: Free (5 positions, 3 watchlist, up to 3 alert rules — one can be a LINE rule, 5 AI chats + smart analyses/day, once-daily digest) · Premium $10/mo (10 positions/10 watchlist/5 alert rules, 20 AI chats/day, LINE + email alerts, once-daily full digest) · Investor $50/mo (unlimited positions & watchlist, 10 alert rules, fundamentals alerts, advanced analytics, priority support). See /pricing to upgrade; billing questions → the support email below.',
		'- Help & FAQ page: /support.',
		'',
		'## Owner & contact (never invent other channels)',
		`- ValphaSignet is built and maintained by the ValphaSignet team. Support contact: ${supportEmail} (email works for bugs, billing, Investor plan activation, feedback). Point users to the /support page for the FAQ.`,
		'',
		'## How to set up notifications (share these exact steps when asked)',
		'- Email alerts (works on ALL plans): 1) Settings → Notifications → enable "Email Alerts". 2) Alerts page → New Rule → pick symbol + condition (price above/below, % change, volume…) → choose the Email channel.',
		'- LINE alerts (linking open to all; delivery requires Premium/Investor): 1) Settings → Notifications → enable the LINE OA switch → "Generate Verification Code". 2) Scan the QR code to add our official LINE OA (@valphasignet, LINE ID @355wfaqz) as a friend. 3) Send the verification code to the OA as a chat message → status becomes "Linked". 4) Alerts page → New Rule → pick the LINE channel. If a Free user asks: they can link it, but delivery requires upgrading.',
		'- In-app alerts appear at /notifications for every rule (default channel). Rule limits: Free 3, Premium 5, Investor unlimited. Special metrics (RSI, P/E) are Investor-only.',
		'',
		'## This user'
	];

	lines.push(`- Plan: ${tierLabel}.`);

	const marketOpen = isMarketOpen();
	lines.push(
		`- Current UTC time: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} — US stock market is ${marketOpen ? 'OPEN (9:30-16:00 ET weekdays)' : 'CLOSED'}.`
	);

	if (wallet && typeof wallet.cash_balance === 'number') {
		lines.push(`- Available cash: $${wallet.cash_balance.toFixed(2)}.`);
	}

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

	if (closed.length > 0) {
		const closedLines = closed.map(
			(c) => `- ${c.symbol}: ${Number(c.pnl) >= 0 ? '+' : ''}${Number(c.pnl).toFixed(2)} (${Number(c.pnl_percent).toFixed(1)}%) closed ${String(c.closed_at || '').slice(0, 10)}`
		);
		lines.push('', 'Recently closed trades (most recent first):');
		lines.push(...closedLines);
	}

	if (alerts.length > 0) {
		const alertLines = alerts
			.slice(0, MAX_ALERTS_IN_PROMPT)
			.map((a) => `- ${a.symbol}: ${a.metric} ${String(a.operator).replace(/_/g, ' ')} ${a.threshold} → [${(a.channels || []).join(', ')}]`);
		lines.push('', 'Active price alerts the user configured:');
		lines.push(...alertLines);
	}

	if (assets.length === 0 && watchlist.length === 0) {
		lines.push('', 'The user has no open positions or watchlist entries visible yet.');
	}

	return lines.join('\n');
}
