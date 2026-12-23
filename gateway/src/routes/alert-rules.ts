/**
 * Alert-rule read + writes via the Worker (no Vercel cold start).
 * Mirrors the BFF `/api/alert-rules` routes (`src/routes/api/alert-rules/
 * +server.ts` + `src/lib/db/alert-rules.ts`): same validation bounds, tier
 * limits (free=3, premium=5, investor=unlimited), update semantics
 * (threshold/operator change resets last_evaluated_value), and crossing-rule
 * seeding. Seeding reads D1 `cached_quotes` directly (the BFF fetched the
 * same data through the Worker anyway).
 */
import type { Env } from '../env';
import { readQuotes } from '../db';
import {
	getAllUserAlertRules,
	insertAlertRule,
	updateAlertRuleRow,
	seedEvaluatedValue,
	deleteAlertRuleRow,
	getUserSubscriptionStatus
} from '../lib/supabase-rest';
import { tierLimits, limitReachedMessage } from '../lib/tiers';
import {
	parseAlertRuleCreate,
	parseAlertRuleUpdate,
	isInvestorOnlyAlertMetric,
	INVESTOR_ONLY_METRIC_MESSAGE
} from '../../../packages/shared/src/alert-rules';

/**
 * Per-channel ceiling check shared by create and update (mirrors the BFF).
 * `excludeId` makes an update count only the user's OTHER rules, so changing
 * a rule's channels cannot slip a second LINE (or email, or Telegram) rule
 * past the free-tier cap. Returns the 403 response, or null when within limits.
 */
function channelLimitResponse(
	limits: ReturnType<typeof tierLimits>,
	existing: Array<{ id?: string; channels?: string[] }>,
	channels: string[],
	excludeId?: string
): Response | null {
	const others = excludeId ? existing.filter((r) => r.id !== excludeId) : existing;
	const count = (c: string) => others.filter((r) => (r.channels ?? []).includes(c)).length;
	if (channels.includes('line') && limits.lineAlertRules !== null && count('line') >= limits.lineAlertRules) {
		return Response.json({ error: limitReachedMessage('lineAlertRules', limits.lineAlertRules) }, { status: 403 });
	}
	if (channels.includes('email') && limits.emailAlertRules !== null && count('email') >= limits.emailAlertRules) {
		return Response.json({ error: limitReachedMessage('emailAlertRules', limits.emailAlertRules) }, { status: 403 });
	}
	if (channels.includes('telegram') && limits.telegramAlertRules !== null && count('telegram') >= limits.telegramAlertRules) {
		return Response.json({ error: limitReachedMessage('telegramAlertRules', limits.telegramAlertRules) }, { status: 403 });
	}
	return null;
}

/**
 * `GET /alert-rules` — all of the user's rules, newest-first.
 *
 * A failed read answers 502 rather than an empty list: "no rules" during a
 * Supabase blip read as if the user's alerts had vanished.
 */
export async function handleAlertRulesList(env: Env, userId: string): Promise<Response> {
	let rows;
	try {
		rows = await getAllUserAlertRules(env, userId);
	} catch (e) {
		console.error('[alert-rules/list] rules read failed:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'rules_unavailable' }, { status: 502 });
	}
	return Response.json(rows);
}

/** The user's rules, or null when they could not be read (the caller answers 502). */
async function readRulesOrFail(
	env: Env,
	userId: string
): Promise<Array<{ id?: string; channels?: string[] }> | null> {
	try {
		return (await getAllUserAlertRules(env, userId)) as Array<{ id?: string; channels?: string[] }>;
	} catch (e) {
		console.error('[alert-rules] rules read failed:', e instanceof Error ? e.message : e);
		return null;
	}
}

function rulesUnreadable(): Response {
	return Response.json(
		{ error: 'Your alert rules could not be read, so nothing was changed. Please try again.' },
		{ status: 502 }
	);
}

/** `POST /alert-rules` — create a rule (tier-gated) + seed crossing rules. */
export async function handleAlertRuleCreate(env: Env, userId: string, req: Request): Promise<Response> {
	const b = parseAlertRuleCreate(await req.json().catch(() => null));
	if (!b) return Response.json({ error: 'Invalid rule payload' }, { status: 400 });
	const { symbol, metric, operator, threshold, channels, cooldown_minutes: cooldown } = b;

	const status = await getUserSubscriptionStatus(env, userId).catch(() => 'free');
	const limits = tierLimits(status);
	// Investor-only metrics are enforced here too, not only by the dialog: the
	// shared parser accepts them from anyone. (A failed plan lookup reads as
	// 'free', which refuses — fail closed.)
	if (isInvestorOnlyAlertMetric(metric) && status !== 'investor') {
		return Response.json({ error: INVESTOR_ONLY_METRIC_MESSAGE }, { status: 403 });
	}
	// FAIL CLOSED: the tier caps below are checked against this list. When it
	// cannot be read the caps cannot be enforced — answering as if the user
	// had zero rules handed out unlimited rules during a Supabase blip.
	const existing = await readRulesOrFail(env, userId);
	if (!existing) return rulesUnreadable();
	if (limits.alertRules !== null && existing.length >= limits.alertRules) {
		return Response.json({ error: limitReachedMessage('alertRules', limits.alertRules) }, { status: 403 });
	}
	// Per-channel ceilings (free tier split: 1 LINE + 3 email) — a rule with
	// both channels consumes one slot from each budget. Mirrors the BFF check.
	const limited = channelLimitResponse(limits, existing, channels ?? []);
	if (limited) return limited;

	const rule = await insertAlertRule(env, userId, {
		symbol: symbol.toUpperCase(),
		metric,
		operator,
		threshold,
		channels: channels as string[],
		cooldown_minutes: cooldown,
		one_shot: b.one_shot === true
	});
	if (!rule) return Response.json({ error: 'Failed to create rule' }, { status: 500 });
	// The row id is needed for seeding; extract defensively (Record shape).

	// Seed last_evaluated_value for crossing rules so the very next cron tick
	// can detect a crossing (otherwise the first tick is wasted as a "seed").
	if (operator === 'crosses_above' || operator === 'crosses_below') {
		try {
			const quotes = await readQuotes(env.DB, [symbol.toUpperCase()]);
			const q = quotes[0] as { price?: number; change_percent?: number } | undefined;
			const metricMap: Record<string, number | undefined> = {
				price: q?.price,
				change_percent: q?.change_percent
			};
			const current = metricMap[metric];
			if (typeof current === 'number' && Number.isFinite(current)) {
				await seedEvaluatedValue(env, userId, String(rule.id), current);
			}
		} catch {
			// Best-effort — the cron will seed on its first tick.
		}
	}

	return Response.json(rule);
}

/** `PUT /alert-rules` — patch { id, updates } (updatable fields whitelisted). */
export async function handleAlertRuleUpdate(env: Env, userId: string, req: Request): Promise<Response> {
	const parsed = parseAlertRuleUpdate(await req.json().catch(() => null));
	if (!parsed) return Response.json({ error: 'No valid updates' }, { status: 400 });
	const { id, updates } = parsed;

	// An update can change channels, so the per-channel ceilings are
	// re-checked here. Without this, a free user could create three in-app
	// rules and then patch LINE onto all of them.
	const newChannels = (updates as { channels?: unknown }).channels;
	if (Array.isArray(newChannels) && newChannels.length > 0) {
		const status = await getUserSubscriptionStatus(env, userId).catch(() => 'free');
		const limits = tierLimits(status);
		// Fail closed, exactly like create.
		const existing = await readRulesOrFail(env, userId);
		if (!existing) return rulesUnreadable();
		const limited = channelLimitResponse(limits, existing, newChannels as string[], id);
		if (limited) return limited;
	}

	const row = await updateAlertRuleRow(env, userId, id, updates as Record<string, unknown>);
	if (!row) return Response.json({ error: 'Failed to update rule' }, { status: 500 });
	return Response.json(row);
}

/** `DELETE /alert-rules?id=X` — remove a rule. */
export async function handleAlertRuleDelete(env: Env, userId: string, url: URL): Promise<Response> {
	const id = url.searchParams.get('id')?.trim();
	if (!id) return Response.json({ error: 'id required' }, { status: 400 });
	// This used to answer ok without looking at the result, so a failed
	// delete left the rule armed and firing after the user removed it.
	if (!(await deleteAlertRuleRow(env, userId, id))) {
		return Response.json({ error: 'Rule could not be deleted. Please try again.' }, { status: 502 });
	}
	return Response.json({ ok: true });
}
