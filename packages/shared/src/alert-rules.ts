/**
 * Alert-rule validation shared by the BFF (`/api/alert-rules`) and the
 * gateway (`/alert-rules`) — the enums + bounds were previously duplicated
 * as a zod schema on one side and const arrays + manual checks on the other.
 *
 * `sanitizeAlertRuleUpdates` additionally fixes a BFF gap: the old zod
 * `record(unknown)` let ARBITRARY fields through to Supabase at runtime (TS
 * types don't guard); this whitelist is enforced at runtime on both sides.
 */

export const ALERT_SYMBOL_MAX = 20;

export const ALERT_METRICS = [
	'price',
	'rsi',
	'pe_ratio',
	'market_cap',
	'dividend_yield',
	'change_percent',
	'volume'
] as const;
export type AlertMetric = (typeof ALERT_METRICS)[number];

/**
 * Metrics that need the fundamentals feed, an Investor-tier feature. The
 * dialog hides them for lower tiers, but that used to be the ONLY gate: the
 * parser below accepted them from anyone, so a free user could create RSI /
 * P/E rules by calling either runtime's API directly. Both runtimes check
 * this on create; the dialog reads the same list.
 */
export const INVESTOR_ONLY_ALERT_METRICS = ['rsi', 'pe_ratio'] as const;

export function isInvestorOnlyAlertMetric(metric: string): boolean {
	return (INVESTOR_ONLY_ALERT_METRICS as readonly string[]).includes(metric);
}

/**
 * The plan-limit 403 for the metrics above. It contains "Upgrade": the
 * client's limit handler (`limit-utils`) matches on that word to show the
 * upgrade prompt instead of a plain error.
 */
export const INVESTOR_ONLY_METRIC_MESSAGE =
	'RSI and P/E alerts are part of the Investor plan. Upgrade to unlock them.';

export const ALERT_OPERATORS = [
	'gt',
	'lt',
	'gte',
	'lte',
	'eq',
	'crosses_above',
	'crosses_below'
] as const;
export type AlertOperator = (typeof ALERT_OPERATORS)[number];

export const ALERT_CHANNELS = ['in_app', 'email', 'line', 'telegram'] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

export interface AlertRuleCreateInput {
	symbol: string;
	metric: AlertMetric;
	operator: AlertOperator;
	threshold: number;
	channels: AlertChannel[];
	/** Whole minutes, >= 1. Defaults to 60. */
	cooldown_minutes: number;
	/** Fire a single time, then auto-deactivate (shows ⏸ fired). */
	one_shot?: boolean;
}

/**
 * Parse a create payload. Defaults mirror the previous behavior on both
 * surfaces: channels default `['in_app']`, cooldown defaults 60.
 * Returns null with no partial results — callers answer a clean 400.
 */
export function parseAlertRuleCreate(body: unknown): AlertRuleCreateInput | null {
	if (typeof body !== 'object' || body === null) return null;
	const b = body as Record<string, unknown>;

	const symbol = typeof b.symbol === 'string' ? b.symbol.trim() : '';
	if (!symbol || symbol.length > ALERT_SYMBOL_MAX) return null;

	const metric = typeof b.metric === 'string' && (ALERT_METRICS as readonly string[]).includes(b.metric)
		? (b.metric as AlertMetric)
		: null;
	if (!metric) return null;

	const operator =
		typeof b.operator === 'string' && (ALERT_OPERATORS as readonly string[]).includes(b.operator)
			? (b.operator as AlertOperator)
			: null;
	if (!operator) return null;

	const threshold = Number(b.threshold);
	if (!Number.isFinite(threshold)) return null;

	let channels: AlertChannel[] = ['in_app'];
	if (Array.isArray(b.channels) && b.channels.length > 0) {
		const filtered = b.channels.filter(
			(c): c is AlertChannel => typeof c === 'string' && (ALERT_CHANNELS as readonly string[]).includes(c)
		);
		if (filtered.length === 0) return null;
		channels = filtered;
	}

	const cooldownRaw = Number(b.cooldown_minutes);
	const cooldown_minutes = Number.isInteger(cooldownRaw) && cooldownRaw >= 1 ? cooldownRaw : 60;

	return {
		symbol,
		metric,
		operator,
		threshold,
		channels,
		cooldown_minutes,
		one_shot: b.one_shot === true
	};
}

/**
 * Whitelist a `{ id, updates }` patch payload to the updatable fields.
 * Returns only the recognized keys with valid value types; `null` when
 * nothing valid remains (caller answers 400). Also returns the parsed `id`
 * separately — `sanitizeAlertRuleUpdateBody` handles the full PUT shape.
 */
export interface AlertRuleUpdateInput {
	id: string;
	updates: Partial<{
		is_active: boolean;
		threshold: number;
		operator: AlertOperator;
		channels: AlertChannel[];
		cooldown_minutes: number;
	}>;
}

export function parseAlertRuleUpdate(body: unknown): AlertRuleUpdateInput | null {
	if (typeof body !== 'object' || body === null) return null;
	const b = body as Record<string, unknown>;
	const id = typeof b.id === 'string' && b.id ? b.id : null;
	if (!id) return null;

	const raw = (typeof b.updates === 'object' && b.updates !== null ? b.updates : {}) as Record<string, unknown>;
	const updates: AlertRuleUpdateInput['updates'] = {};
	if (typeof raw.is_active === 'boolean') updates.is_active = raw.is_active;
	if (typeof raw.threshold === 'number' && Number.isFinite(raw.threshold)) updates.threshold = raw.threshold;
	if (typeof raw.operator === 'string' && (ALERT_OPERATORS as readonly string[]).includes(raw.operator)) {
		updates.operator = raw.operator as AlertOperator;
	}
	if (Array.isArray(raw.channels)) {
		const ch = raw.channels.filter(
			(c): c is AlertChannel => typeof c === 'string' && (ALERT_CHANNELS as readonly string[]).includes(c)
		);
		if (ch.length > 0) updates.channels = ch;
	}
	if (
		typeof raw.cooldown_minutes === 'number' &&
		Number.isInteger(raw.cooldown_minutes) &&
		raw.cooldown_minutes >= 1
	) {
		updates.cooldown_minutes = raw.cooldown_minutes;
	}

	if (Object.keys(updates).length === 0) return null;
	return { id, updates };
}
