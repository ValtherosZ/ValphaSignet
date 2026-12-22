/**
 * Every table that stores rows keyed by `user_id` — the single source for the
 * PDPA export (`/api/account/export`) and both erasure routes
 * (`/api/account/delete`, `/api/admin/delete-user`).
 *
 * The three lists used to be kept by hand and drifted: journal rows were
 * deleted on erasure but never exported, and push subscriptions plus the
 * LINE/Telegram delivery ledgers survived erasure altogether.
 *
 * Tables that are not on the live database yet belong here as well, so
 * erasure covers them from the moment they are created: a delete against a
 * missing table fails for that table only, and the export reports it as
 * empty.
 */
export const USER_DATA_TABLES = [
	'user_profiles',
	'assets',
	'closed_trades',
	'wallet_settings',
	'balance_entries',
	'trade_journal',
	'fills',
	'journal_state',
	'watchlist',
	'alert_rules',
	'strategies',
	'notifications',
	'big_move_dedupe',
	'user_notification_preferences',
	'push_subscriptions',
	'line_logs',
	'telegram_logs',
	'email_logs',
	'ai_usage_daily',
	'ai_user_usage',
	'ai_rate_windows',
	'idempotency_keys',
	'consent_log'
] as const;

export type UserDataTable = (typeof USER_DATA_TABLES)[number];

/** Kept after erasure: timestamped proof of consent (docs/PDPA/retention-schedule.md). */
const RETAINED_ON_ERASURE: ReadonlySet<string> = new Set(['consent_log']);

export function erasureTables(): UserDataTable[] {
	return USER_DATA_TABLES.filter((table) => !RETAINED_ON_ERASURE.has(table));
}
