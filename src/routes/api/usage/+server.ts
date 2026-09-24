import type { RequestHandler } from '@sveltejs/kit';

/**
 * GET /api/usage — the signed-in user's lifetime AI totals for the Settings
 * "AI Chat" card: messages, real tokens, and spend vs. tier budget (THB).
 * Reads are fail-soft: any DB hiccup returns zeroes rather than 500s — this
 * endpoint is display-only.
 */
export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { tierLimits, usdToThb, thbToUsd } = await import('$shared/tiers');
	const { supabaseAdmin } = await import('$lib/db/supabase-client');

	const status = await getSubscriptionStatus(userId).catch(() => 'free');
	const limits = tierLimits(status);
	const budgetUsd = limits.aiBudgetThb === null ? null : thbToUsd(limits.aiBudgetThb);

	let messages = 0;
	let promptTokens = 0;
	let completionTokens = 0;
	let costUsd = 0;
	try {
		// 'ai_user_usage' isn't in the generated Database types (hand-managed
		// live schema) — cast the client locally instead of fighting inference.
		const db = supabaseAdmin as unknown as {
			from: (table: string) => {
				select: (columns: string) => {
					eq: (column: string, value: string) => PromiseLike<{ data: unknown; error: unknown }>;
				};
			};
		};
		const { data, error } = await db
			.from('ai_user_usage')
			.select('messages,prompt_tokens,completion_tokens,cost_usd')
			.eq('user_id', userId);
		if (!error && Array.isArray(data)) {
			for (const row of data as Array<{
				messages?: number | null;
				prompt_tokens?: number | null;
				completion_tokens?: number | null;
				cost_usd?: number | null;
			}>) {
				messages += row.messages ?? 0;
				promptTokens += Number(row.prompt_tokens ?? 0);
				completionTokens += Number(row.completion_tokens ?? 0);
				costUsd += Number(row.cost_usd ?? 0);
			}
		}
	} catch {
		/* display-only — defaults are fine */
	}

	const budgetThb = limits.aiBudgetThb;
	return Response.json({
		messages,
		promptTokens,
		completionTokens,
		spentThb: Math.round(usdToThb(costUsd) * 100) / 100,
		budgetThb, // null = unlimited (Investor)
		tier: status
	});
};
