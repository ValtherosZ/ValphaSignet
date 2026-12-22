import type { RequestHandler } from '@sveltejs/kit';
import type { AlertRule } from '@/lib/db/types';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';
import { env } from '$env/dynamic/private';

// Mirrors the auth pattern in /api/cron/warm — Vercel Cron sends
// `Authorization: Bearer <CRON_SECRET>` automatically when the env var is set.
const CRON_SECRET = env.CRON_SECRET || '';

// Internal calls must hit the PUBLIC production alias. The per-deployment
// VERCEL_URL sits behind Deployment Protection (returns 401), so default to the
// public domain and allow an override via env. Use the www host: the apex
// valphasignet.xyz 308-redirects to www on every request, adding a wasted
// round-trip to each fundamentals fetch.
const BASE_URL =
	env.ALERT_CRON_BASE_URL ||
	env.PUBLIC_SITE_URL ||
	'https://www.valphasignet.xyz';

function unauthorized() {
	return Response.json({ error: 'forbidden' }, { status: 403 });
}

/** LEVEL OPERATORS (gt/lt/gte/lte/eq) are episode-based (2026-10, mirrors
 * the Worker's alert-check): they fire on the RISING edge — when the
 * condition first becomes true — and re-arm only after it goes false once.
 * A permanently-true rule fires ONCE instead of re-spamming every cooldown;
 * last_evaluated_value carries the previous state. First evaluation
 * (lastEvaluated null) fires immediately if already true. */
function evaluateCondition(
	operator: string,
	currentValue: number,
	threshold: number,
	lastEvaluated: number | null,
): boolean {
	const wasTrue = (v: number): boolean => {
		switch (operator) {
			case 'gt':
				return v > threshold;
			case 'lt':
				return v < threshold;
			case 'gte':
				return v >= threshold;
			case 'lte':
				return v <= threshold;
			case 'eq':
				return Math.abs(v - threshold) <= Math.max(0.01, Math.abs(threshold) * 0.001);
			default:
				return false;
		}
	};

	switch (operator) {
		case 'gt':
		case 'lt':
		case 'gte':
		case 'lte':
		case 'eq':
			// Rising edge: true now AND (first evaluation → allow the first
			// fire, OR previously false → the condition just became true).
			return wasTrue(currentValue) && (lastEvaluated === null || !wasTrue(lastEvaluated));
		case 'crosses_above':
			if (lastEvaluated === null) return false;
			return lastEvaluated <= threshold && currentValue > threshold;
		case 'crosses_below':
			if (lastEvaluated === null) return false;
			return lastEvaluated >= threshold && currentValue < threshold;
		default:
			return false;
	}
}

function operatorLabel(op: string): string {
	return (
		{
			gt: '>',
			lt: '<',
			gte: '>=',
			lte: '<=',
			eq: '=',
			crosses_above: 'crossed above',
			crosses_below: 'crossed below',
		} as Record<string, string>
	)[op] || op;
}

async function fetchQuotes(symbols: string[]): Promise<Record<string, any>> {
	if (symbols.length === 0) return {};
	const batch = await getWorkerQuotes(symbols);
	return batch ? workerBatchToFlat(batch) : {};
}

async function fetchFundamentals(symbols: string[]): Promise<Map<string, any>> {
	const map = new Map<string, any>();
	if (symbols.length === 0) return map;
	try {
		const res = await fetch(
			`${BASE_URL}/api/screener?q=${symbols.join(',')}&limit=${symbols.length}`,
			{ signal: AbortSignal.timeout(10_000) },
		);
		if (res.ok) {
			const data = await res.json();
			for (const r of data.results || []) map.set(r.symbol.toUpperCase(), r);
		}
	} catch {}
	return map;
}

/** Resolve the metric's current value from quote + fundamentals, or null if unavailable. */
function resolveValue(rule: AlertRule, quote: any, fund: any): number | null {
	switch (rule.metric) {
		case 'price':
			return quote?.price ?? fund?.price ?? null;
		case 'change_percent':
			return quote?.changePercent ?? fund?.changePercent ?? null;
		case 'rsi':
			return fund?.rsi ?? null;
		case 'pe_ratio':
			return fund?.pe ?? null;
		case 'volume':
			return fund?.volume ?? null;
		case 'market_cap':
			return fund?.marketCap ?? null;
		case 'dividend_yield':
			return fund?.divYield ?? null;
		case 'macd_signal':
			// Screener does not expose MACD. Until a MACD source is wired up, these
			// rules can't be evaluated — surfaced in the response so it's not silent.
			return null;
		default:
			return null;
	}
}

export const GET: RequestHandler = async ({ request, url }) => {
	if (!CRON_SECRET) return unauthorized();
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${CRON_SECRET}`) return unauthorized();

	// Secret-gated test hook: `?testEmailTo=you@example.com` sends one sample
	// email so delivery can be verified without waiting for a real trigger.
	const testEmailTo = url.searchParams.get('testEmailTo');
	if (testEmailTo) {
	const { sendAlertEmail, isEmailConfigured } = await import('@/lib/email');
		if (!isEmailConfigured()) {
			return Response.json({ ok: false, error: 'RESEND_API_KEY not set' }, { status: 503 });
		}
		const r = await sendAlertEmail({
			to: testEmailTo,
			symbol: 'AAPL',
			title: 'AAPL Price Alert (test)',
			message: 'This is a test alert from ValphaSignet. If you received this, email delivery is working.',
			severity: 'info',
			actionPath: '/stock/AAPL',
		});
		return Response.json({ ok: !!r.ok, result: r });
	}

	const start = Date.now();
	const {
		getAllActiveAlertRulesGlobal,
		createNotification,
		tryClaimRule,
		updateEvaluatedValue,
	} = await import('@/lib/db/alert-rules');
	const { getUserEmail } = await import('@/lib/server/clerk-user');
	const { sendAlertEmail, isEmailConfigured, emailCountToday, logEmailSent } = await import('@/lib/email');
	const { getEmailOptedInUserIds, getLineLinkedUserMap, getTelegramLinkedUserMap } = await import('@/lib/db/notification-preferences');
	const { sendText } = await import('@/lib/server/line');
	const { tierLimits } = await import('$shared/tiers');
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');

	// Resolve each user's email at most once per run.
	const emailCache = new Map<string, string | null>();
	async function emailFor(userId: string): Promise<string | null> {
		if (emailCache.has(userId)) return emailCache.get(userId)!;
		const e = await getUserEmail(userId);
		emailCache.set(userId, e);
		return e;
	}

	// Resolve each user's tier at most once per run (tiered email cap).
	const tierCache = new Map<string, string>();
	async function tierFor(userId: string): Promise<string> {
		if (tierCache.has(userId)) return tierCache.get(userId)!;
		const t = await getSubscriptionStatus(userId).catch(() => 'free');
		tierCache.set(userId, t);
		return t;
	}

	try {
		// Worker handles price/change_percent every minute — skip to prevent double-fire.
		const rules = (await getAllActiveAlertRulesGlobal()).filter(
			(r) => r.metric !== 'price' && r.metric !== 'change_percent'
		);
		if (rules.length === 0) {
			return Response.json({ ok: true, rules: 0, triggered: 0, ms: Date.now() - start });
		}

		const symbols = [...new Set(rules.map((r) => r.symbol.toUpperCase()))];
		const [quotes, fundamentals, emailOptedIn, lineUsers, telegramUsers] = await Promise.all([
			fetchQuotes(symbols),
			fetchFundamentals(symbols),
			getEmailOptedInUserIds(),
			getLineLinkedUserMap(),
			getTelegramLinkedUserMap(),
		]);

		let triggeredCount = 0;
		let emailsSent = 0;
		let emailsSkippedChannel = 0;
		let unresolved = 0;
		let skippedMacd = 0;
		let linePushed = 0;
		let telegramPushed = 0;

		for (const rule of rules) {
			const sym = rule.symbol.toUpperCase();
			const quote = quotes[sym];
			const fund = fundamentals.get(sym);

			const currentValue = resolveValue(rule, quote, fund);
			if (currentValue === null) {
				if (rule.metric === 'macd_signal') skippedMacd++;
				else unresolved++;
				continue;
			}

			const lastEvaluated = rule.last_evaluated_value;
			const triggered = evaluateCondition(
				rule.operator,
				currentValue,
				rule.threshold,
				lastEvaluated,
			);

			// Persist the value every run so crossing detection survives restarts.
			await updateEvaluatedValue(rule.id, currentValue, rule.user_id).catch(() => {});

			if (!triggered) continue;

			// Atomically claim the rule (atomic cooldown — prevents duplicates).
			const claimed = await tryClaimRule(rule.id, rule.cooldown_minutes, rule.trigger_count, rule.user_id).catch(() => false);
			if (!claimed) continue;
			// Count the trigger regardless of which channels fire (in-app/email/LINE).
			triggeredCount++;

			// One-shot rules self-deactivate after their first trigger —
			// the rules list shows them as paused ("fired").
			if (rule.one_shot) {
				const { deactivateRule } = await import('@/lib/db/alert-rules');
				await deactivateRule(rule.id, rule.user_id).catch(() => {});
			}

			const metricLabel = rule.metric === 'price' ? 'price' : rule.metric;
			const title = `${rule.symbol} ${rule.metric === 'price' ? 'Price' : rule.metric} Alert`;
			const message = `${rule.symbol} ${metricLabel} is now ${currentValue.toFixed(2)} (${operatorLabel(rule.operator)} ${rule.threshold}).`;

			try {
				// In-app notification — only when the user selected the in-app channel.
				if (rule.channels.includes('in_app')) {
					await createNotification(
						{
							alert_rule_id: rule.id,
							symbol: rule.symbol,
							title,
							message,
							metric: rule.metric,
							current_value: currentValue,
							threshold_value: rule.threshold,
							type: 'price_alert',
							severity: 'warning',
							action_url: `/stock/${rule.symbol}`,
						},
						rule.user_id,
					);
				}

				// Email — only if user opted into email globally AND rule selected
				// email, AND today's per-rule count is under the tier cap
				// (free 1 / premium 5 / investor 10 — mirrors the Worker's
				// alert-check path so both pipelines stay in lockstep).
				if (rule.channels.includes('email') && emailOptedIn.has(rule.user_id)) {
					const userTier = await tierFor(rule.user_id);
					const sentToday = await emailCountToday(rule.user_id, rule.id);
					if (isEmailConfigured() && sentToday < tierLimits(userTier).alertEmailsPerDay) {
						const to = await emailFor(rule.user_id);
						if (to) {
						const r = await sendAlertEmail({
							to,
							symbol: rule.symbol,
							title,
							message,
							severity: 'warning',
							actionPath: `/stock/${rule.symbol}`,
							companyName: fund?.name,
							sector: fund?.sector,
							price: quote?.price ?? fund?.price,
							changePercent: quote?.changePercent ?? fund?.changePercent,
							condition: `${operatorLabel(rule.operator)} ${rule.threshold}`,
							isCrypto: rule.symbol.toUpperCase().endsWith('-USD'),
						});
							if (r.ok) {
								emailsSent++;
								await logEmailSent(rule.user_id, rule.id, rule.symbol, quote?.price ?? fund?.price ?? null);
							}
						}
					}
				} else {
					emailsSkippedChannel++;
				}

				// LINE push — simple text message for fundamental alerts (premium+ only).
				if (rule.channels.includes('line')) {
					const lineUserId = lineUsers.get(rule.user_id);
					// Tier gate: LINE delivery requires premium or above.
					const userTier = lineUserId ? await tierFor(rule.user_id) : 'free';
					// Guarded with an inner block, never `continue`: a `continue`
					// here also skipped the Telegram send below for any rule whose
					// user had no LINE account linked.
					if (lineUserId && userTier !== 'free') {
						// sendText returns a structured result and logs failures with
						// the [line] prefix — no silent drops, no thrown errors.
						const r = await sendText(lineUserId, `${title}\n${message}`);
						if (r.ok) linePushed++;
					}
				}

				// Telegram push — free-form sendMessage (no templates). Mirrors
				// the LINE sibling: premium+ (the Worker pipeline is the primary
				// Telegram path with the full tiered telegram_logs ledger caps).
				if (rule.channels.includes('telegram')) {
					const tgChatId = telegramUsers.get(rule.user_id);
					if (tgChatId) {
						const tgTier = await tierFor(rule.user_id);
						if (tgTier !== 'free') {
							const { sendTelegramMessage } = await import('@/lib/server/telegram');
							const r = await sendTelegramMessage(tgChatId, `${title}\n${message}`);
							if (r.ok) telegramPushed++;
						}
					}
				}
			} catch (e: any) {
				console.error(`[cron/evaluate-alerts] rule ${rule.id} failed:`, e?.message || e);
			}
		}

		const ms = Date.now() - start;
		return Response.json({
			ok: true,
			rules: rules.length,
			symbols: symbols.length,
			triggered: triggeredCount,
			emailsSent,
			emailsSkippedChannel,
			linePushed,
			telegramPushed,
			unresolved,
			skippedMacd,
			ms,
		});
	} catch (e: any) {
		console.error('[cron/evaluate-alerts] error:', e?.message || e);
		return Response.json({ ok: false, error: e?.message || 'unknown' }, { status: 500 });
	}
};
