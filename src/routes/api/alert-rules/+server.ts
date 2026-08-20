import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';
import { env } from '$env/dynamic/private';

const createRuleSchema = z.object({
	symbol: z.string().min(1).max(20),
	metric: z.enum(['price', 'rsi', 'pe_ratio', 'market_cap', 'dividend_yield', 'change_percent', 'volume']),
	operator: z.enum(['gt', 'lt', 'gte', 'lte', 'eq', 'crosses_above', 'crosses_below']),
	threshold: z.number(),
	channels: z.array(z.enum(['in_app', 'email', 'line'])).default(['in_app']),
	cooldown_minutes: z.number().int().min(1).default(60),
});

const updateRuleSchema = z.object({
	id: z.string().min(1),
	updates: z.record(z.string(), z.unknown()),
});

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'forbidden' }, { status: 403 });
	const { getAllAlertRules } = await import('@/lib/db/alert-rules');
	const rules = await getAllAlertRules(userId);
	return Response.json(rules);
};


export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'forbidden' }, { status: 403 });
	const raw = await event.request.json();
	const body = createRuleSchema.parse(raw);

	// Tier-aware limit: free=3, premium=5, investor=unlimited.
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { getAllAlertRules } = await import('@/lib/db/alert-rules');
	const { ALERT_RULE_LIMITS, tierLimit } = await import('@/lib/server/subscription');
	const status = await getSubscriptionStatus(userId);
	const ruleLimit = tierLimit(status, ALERT_RULE_LIMITS);
	if (ruleLimit !== Infinity) {
		const existing = await getAllAlertRules(userId);
		if (existing.length >= ruleLimit) {
			return Response.json(
				{ error: `Your plan allows up to ${ruleLimit} alert rules. Upgrade for more.` },
				{ status: 403 },
			);
		}
	}

	const { createAlertRule, updateEvaluatedValue } = await import('@/lib/db/alert-rules');
	const rule = await createAlertRule(body as any, userId);

	// Seed last_evaluated_value for crossing rules so the very next cron tick
	// can detect a crossing (otherwise the first tick is wasted as a "seed").
	if (body.operator === 'crosses_above' || body.operator === 'crosses_below') {
		try {
			const { getWorkerQuotes, workerBatchToFlat } = await import('@/lib/server/worker');
			const sym = body.symbol.toUpperCase();
			const batch = await getWorkerQuotes([sym]);
			const quotes = batch ? workerBatchToFlat(batch) : {};
			const quote = quotes[sym];
			let currentValue: number | null = null;

			if (quote) {
				const metricMap: Record<string, string> = {
					price: 'price',
					change_percent: 'changePercent',
				};
				currentValue = (quote as any)[metricMap[body.metric] ?? ''] ?? null;
			}

			if (currentValue === null) {
				const baseUrl = env.PUBLIC_SITE_URL || 'https://valphasignet.xyz';
				const res = await fetch(`${baseUrl}/api/screener?q=${sym}&limit=1`, {
					signal: AbortSignal.timeout(8_000),
				});
				if (res.ok) {
					const data = await res.json();
					const fund = (data.results || [])[0];
					if (fund) {
						const fundMap: Record<string, string> = {
							price: 'price',
							rsi: 'rsi',
							pe_ratio: 'pe',
							volume: 'volume',
							market_cap: 'marketCap',
							dividend_yield: 'divYield',
							change_percent: 'changePercent',
						};
						currentValue = fund[fundMap[body.metric] ?? ''] ?? null;
					}
				}
			}

			if (currentValue !== null) {
				await updateEvaluatedValue(rule.id, currentValue, userId);
			}
		} catch {
			// Best-effort — if seeding fails, the cron will seed on its first tick.
		}
	}

	return Response.json(rule);
};

export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const raw = await event.request.json();
	const body = updateRuleSchema.parse(raw);
	const { updateAlertRule } = await import('@/lib/db/alert-rules');
	const rule = await updateAlertRule(body.id, body.updates, userId);
	return Response.json(rule);
};

export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const id = event.url.searchParams.get('id');
	if (!id) return Response.json({ error: 'id required' }, { status: 400 });
	const { deleteAlertRule } = await import('@/lib/db/alert-rules');
	await deleteAlertRule(id, userId);
	return Response.json({ ok: true });
};
