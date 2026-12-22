import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import {
	parseAlertRuleCreate,
	parseAlertRuleUpdate,
	isInvestorOnlyAlertMetric,
	INVESTOR_ONLY_METRIC_MESSAGE
} from '$shared/alert-rules';
import { tierLimits, limitReachedMessage } from '$shared/tiers';

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const { getAllAlertRules } = await import('@/lib/db/alert-rules');
	const rules = await getAllAlertRules(userId);
	return Response.json(rules);
};


export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const body = parseAlertRuleCreate(await event.request.json().catch(() => null));
	if (!body) return Response.json({ error: 'Invalid rule payload' }, { status: 400 });

	// Tier-aware limit — matrix + message from the shared single source.
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const { getAllAlertRules } = await import('@/lib/db/alert-rules');
	const status = await getSubscriptionStatus(userId);
	const limits = tierLimits(status);
	// Investor-only metrics are enforced here, not only by the dialog: the
	// shared parser accepts them from anyone.
	if (isInvestorOnlyAlertMetric(body.metric) && status !== 'investor') {
		return Response.json({ error: INVESTOR_ONLY_METRIC_MESSAGE }, { status: 403 });
	}
	const existing = await getAllAlertRules(userId);
	if (limits.alertRules !== null && existing.length >= limits.alertRules) {
		return Response.json({ error: limitReachedMessage('alertRules', limits.alertRules) }, { status: 403 });
	}
	// Per-channel ceilings (free tier split: 1 LINE + 3 email). A rule that
	// selects BOTH channels consumes one slot from each budget. null = the
	// tier has no per-channel cap (paid tiers use the total above).
	const limited = channelLimitResponse(limits, existing, (body.channels ?? []) as string[]);
	if (limited) return limited;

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

/**
 * Per-channel ceiling check shared by POST and PUT. `excludeId` makes an
 * update count only the user's OTHER rules, so changing a rule's channels
 * cannot slip a second LINE (or email, or Telegram) rule past the free-tier
 * cap. Returns the 403 response, or null when within limits.
 */
function channelLimitResponse(
	limits: ReturnType<typeof tierLimits>,
	existing: { id: string; channels?: string[] | null }[],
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

export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const body = parseAlertRuleUpdate(await event.request.json().catch(() => null));
	if (!body) return Response.json({ error: 'No valid updates' }, { status: 400 });

	// An update can change channels, so the per-channel ceilings are
	// re-checked here. Without this, a free user could create three in-app
	// rules and then patch LINE onto all of them.
	const newChannels = (body.updates as { channels?: unknown }).channels;
	if (Array.isArray(newChannels) && newChannels.length > 0) {
		const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
		const { getAllAlertRules } = await import('@/lib/db/alert-rules');
		const limits = tierLimits(await getSubscriptionStatus(userId));
		const existing = await getAllAlertRules(userId);
		const limited = channelLimitResponse(limits, existing, newChannels as string[], body.id);
		if (limited) return limited;
	}

	const { updateAlertRule } = await import('@/lib/db/alert-rules');
	const rule = await updateAlertRule(body.id, body.updates, userId);
	return Response.json(rule);
};

export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const id = event.url.searchParams.get('id');
	if (!id) return Response.json({ error: 'id required' }, { status: 400 });
	const { deleteAlertRule } = await import('@/lib/db/alert-rules');
	await deleteAlertRule(id, userId);
	return Response.json({ ok: true });
};
