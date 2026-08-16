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
import { tierLimits } from '../lib/tiers';

const METRICS = ['price', 'rsi', 'pe_ratio', 'market_cap', 'dividend_yield', 'change_percent', 'volume'];
const OPERATORS = ['gt', 'lt', 'gte', 'lte', 'eq', 'crosses_above', 'crosses_below'];
const CHANNELS = ['in_app', 'email', 'line'];

/** `GET /alert-rules` — all of the user's rules, newest-first. */
export async function handleAlertRulesList(env: Env, userId: string): Promise<Response> {
	const rows = await getAllUserAlertRules(env, userId).catch(() => []);
	return Response.json(rows);
}

/** `POST /alert-rules` — create a rule (tier-gated) + seed crossing rules. */
export async function handleAlertRuleCreate(env: Env, userId: string, req: Request): Promise<Response> {
	const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
	const symbol = typeof b?.symbol === 'string' ? b.symbol.trim() : '';
	const metric = typeof b?.metric === 'string' ? b.metric : '';
	const operator = typeof b?.operator === 'string' ? b.operator : '';
	const threshold = Number(b?.threshold);
	const channels = Array.isArray(b?.channels) && b.channels.length > 0
		? (b!.channels as unknown[]).filter((c): c is string => typeof c === 'string' && CHANNELS.includes(c))
		: ['in_app'];
	const cooldownRaw = Number(b?.cooldown_minutes);
	const cooldown = Number.isInteger(cooldownRaw) && cooldownRaw >= 1 ? cooldownRaw : 60;

	if (!symbol || symbol.length > 20) return Response.json({ error: 'Invalid symbol' }, { status: 400 });
	if (!METRICS.includes(metric)) return Response.json({ error: 'Invalid metric' }, { status: 400 });
	if (!OPERATORS.includes(operator)) return Response.json({ error: 'Invalid operator' }, { status: 400 });
	if (!Number.isFinite(threshold)) return Response.json({ error: 'Invalid threshold' }, { status: 400 });

	const status = await getUserSubscriptionStatus(env, userId).catch(() => 'free');
	const limit = tierLimits(status).alertRules;
	if (limit !== null) {
		const existing = await getAllUserAlertRules(env, userId).catch(() => [] as unknown[]);
		if (existing.length >= limit) {
			return Response.json(
				{ error: `Your plan allows up to ${limit} alert rules. Upgrade for more.` },
				{ status: 403 }
			);
		}
	}

	const rule = await insertAlertRule(env, userId, {
		symbol: symbol.toUpperCase(),
		metric,
		operator,
		threshold,
		channels,
		cooldown_minutes: cooldown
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
	const body = (await req.json().catch(() => null)) as { id?: unknown; updates?: unknown } | null;
	const id = typeof body?.id === 'string' ? body.id : '';
	if (!id) return Response.json({ error: 'Invalid id' }, { status: 400 });

	const raw = (body?.updates ?? {}) as Record<string, unknown>;
	const updates: Record<string, unknown> = {};
	if (typeof raw.is_active === 'boolean') updates.is_active = raw.is_active;
	if (typeof raw.threshold === 'number' && Number.isFinite(raw.threshold)) updates.threshold = raw.threshold;
	if (typeof raw.operator === 'string' && OPERATORS.includes(raw.operator)) updates.operator = raw.operator;
	if (Array.isArray(raw.channels)) {
		const ch = raw.channels.filter((c): c is string => typeof c === 'string' && CHANNELS.includes(c));
		if (ch.length > 0) updates.channels = ch;
	}
	if (typeof raw.cooldown_minutes === 'number' && Number.isInteger(raw.cooldown_minutes) && raw.cooldown_minutes >= 1) {
		updates.cooldown_minutes = raw.cooldown_minutes;
	}
	if (Object.keys(updates).length === 0) {
		return Response.json({ error: 'No valid updates' }, { status: 400 });
	}

	const row = await updateAlertRuleRow(env, userId, id, updates);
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
