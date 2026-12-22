/**
 * Validation for `POST /api/assets { action: 'update' }`.
 *
 * The position edit used to pass `updates` straight into the row update. The
 * database trusts its inputs: a negative quantity (or cost) made the cost
 * basis negative, which passed the buying-power check and CREDITED cash. And
 * because nothing filtered the keys, any other column — `user_id`, `symbol`,
 * `is_active` — could be rewritten from the client.
 *
 * Pure (no Supabase import) so the rules are unit-tested in
 * position-update.test.ts.
 */

export interface PositionUpdate {
	quantity?: number;
	average_cost?: number;
	strategy_id?: string | null;
	stop_loss?: number | null;
	take_profit?: number | null;
	notes?: string | null;
}

export type PositionUpdateResult =
	| { ok: true; id: string; updates: PositionUpdate }
	| { ok: false; error: string };

const isPositive = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNonNegative = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const isNullable = (v: unknown, check: (x: unknown) => boolean): boolean => v === null || check(v);

/** The only columns a position edit may touch, each with its own rule. */
const FIELD_RULES: Record<string, { valid: (v: unknown) => boolean; error: string }> = {
	quantity: { valid: isPositive, error: 'A quantity above zero is required.' },
	average_cost: { valid: isNonNegative, error: 'A cost of zero or more is required.' },
	strategy_id: {
		valid: (v) => isNullable(v, (x) => typeof x === 'string' && x.length > 0),
		error: 'A strategy must be an id or null.'
	},
	stop_loss: { valid: (v) => isNullable(v, isPositive), error: 'A stop loss must be above zero or null.' },
	take_profit: { valid: (v) => isNullable(v, isPositive), error: 'A take profit must be above zero or null.' },
	notes: { valid: (v) => isNullable(v, (x) => typeof x === 'string'), error: 'Notes must be text or null.' }
};

export function parsePositionUpdate(id: unknown, updates: unknown): PositionUpdateResult {
	if (typeof id !== 'string' || id.length === 0) {
		return { ok: false, error: 'A position id is required.' };
	}
	if (typeof updates !== 'object' || updates === null || Array.isArray(updates)) {
		return { ok: false, error: 'updates must be an object.' };
	}

	for (const [key, value] of Object.entries(updates)) {
		const rule = FIELD_RULES[key];
		if (!rule) return { ok: false, error: 'That field cannot be edited.' };
		if (!rule.valid(value)) return { ok: false, error: rule.error };
	}

	return { ok: true, id, updates: updates as PositionUpdate };
}
