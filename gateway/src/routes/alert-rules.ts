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
	parseAlertRuleUpdate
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

/** `GET /alert-rules` — all of the user's rules, newest-first. */
export async function handleAlertRulesList(env: Env, userId: string): Promise<Response> {
	const rows = await getAllUserAlertRules(env, userId).catch(() => []);
	return Response.json(rows);
}

/** `POST /alert-rules` — create a rule (tier-gated) + seed crossing rules. */
export async function handleAlertRuleCreate(env: Env, userId: string, req: Request): Promise<Response> {
	const b = parseAlertRuleCreate(await req.json().catch(() => null));
	if (!b) return Response.json({ error: 'Invalid rule payload' }, { status: 400 });
	const { symbol, metric, operator, threshold, channels, cooldown_minutes: cooldown } = b;

	const status = await getUserSubscriptionStatus(env, userId).catch(() => 'free');
	const limits = tierLimits(status);
	const existing = (await getAllUserAlertRules(env, userId).catch(
		() => [] as Array<{ channels?: string[] }>
	)) as Array<{ channels?: string[] }>;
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
		const existing = (await getAllUserAlertRules(env, userId).catch(
			() => [] as Array<{ id?: string; channels?: string[] }>
		)) as Array<{ id?: string; channels?: string[] }>;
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
	await deleteAlertRuleRow(env, userId, id);
	return Response.json({ ok: true });
}
