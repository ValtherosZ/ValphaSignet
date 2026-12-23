/**
 * Thin Supabase REST (PostgREST) client for the Worker alert pipeline.
 *
 * The Worker can't use the `@supabase/supabase-js` SDK (it pulls in Node
 * polyfills), so this module talks to the REST API directly with `fetch()`.
 * Service-role key bypasses RLS — same authority as the SvelteKit server
 * client.
 */
import type { Env } from '../env';
import * as Sentry from '@sentry/cloudflare';
import { kvGet, kvPut } from './kv-cache';

const REST_TIMEOUT_MS = 8_000;
/** TTL for the every-minute preference-map caches (warm + alert ticks). */
const PREFS_CACHE_TTL_SEC = 1800;

/** Minimal alert-rule shape needed for evaluation (mirrors the DB row). */
export interface AlertRuleRow {
	id: string;
	user_id: string;
	symbol: string;
	metric: string;
	operator: string;
	threshold: number;
	channels: string[];
	is_active: boolean;
	cooldown_minutes: number;
	one_shot: boolean;
	last_triggered_at: string | null;
	last_evaluated_value: number | null;
	trigger_count: number;
}

/** User↔LINE mapping from `user_notification_preferences`. */
export interface LineUserRow {
	user_id: string;
	line_user_id: string;
}

/** Notification payload for `POST /rest/v1/notifications`. */
export interface NotificationInsert {
	user_id: string;
	alert_rule_id: string | null;
	symbol: string;
	title: string;
	message: string;
	metric: string;
	current_value: number | null;
	threshold_value: number | null;
	is_read: boolean;
	type: string;
	severity: string;
	action_url: string | null;
	/** Mock-parity extras (migration 017). All optional — see createNotification for the pre-017 fallback. */
	condition?: string;
	delta_value?: number | null;
	delta_percent?: number | null;
	channels?: string[];
	insight?: string | null;
}

/**
 * Thrown by `rest({ strict: true })` when a request fails at the
 * infrastructure level (network error, timeout, or HTTP ≥ 500). Callers that
 * must distinguish "no data" from "storage down" catch this — e.g. the Stripe
 * webhook answers 500 so Stripe retries with backoff instead of silently
 * dropping a tier update.
 */
export class SupabaseRestError extends Error {}

/** Server-side trace for infra failures (was console-only — P1-6). */
function captureSupabaseFailure(method: string, path: string, detail: string): void {
	// Strip filters (they carry user_ids) — table name only.
	const table = path.split('?')[0] ?? path;
	console.error(`[supabase-rest] ${method} ${table} failed: ${detail}`);
	Sentry.withScope((scope) => {
		scope.setTag('layer', 'supabase-rest');
		scope.setContext('request', { method, table });
		Sentry.captureMessage(`supabase-rest ${method} ${table}: ${detail}`, 'warning');
	});
}

/** Generic PostgREST request — returns parsed JSON, or null on error. */
async function rest<T>(
	env: Env,
	method: string,
	path: string,
	body?: unknown,
	query?: Record<string, string>,
	opts?: { strict?: boolean; /** throw on ANY non-ok status (not just ≥500/network) */ throwOn?: 'infra' | 'any' }
): Promise<T | null> {
	const url = new URL(`${env.SUPABASE_URL}/rest/v1/${path}`);
	if (query) for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);

	let res: Response;
	try {
		res = await fetch(url.toString(), {
			method,
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
				'Content-Type': 'application/json',
				Prefer: 'return=representation'
			},
			body: body ? JSON.stringify(body) : undefined,
			signal: AbortSignal.timeout(REST_TIMEOUT_MS)
		});
	} catch (e) {
		console.error(`[supabase-rest] ${method} ${path} threw:`, e);
		captureSupabaseFailure(method, path, e instanceof Error ? e.message : String(e));
		if (opts?.strict || opts?.throwOn) throw new SupabaseRestError(`${method} ${path} failed: ${(e as Error).message}`);
		return null;
	}
	if (!res.ok) {
		const detail = await res.text().catch(() => '');
		captureSupabaseFailure(method, path, `→ ${res.status}: ${detail.slice(0, 200)}`);
		if (opts?.throwOn === 'any' || (opts?.strict && res.status >= 500)) {
			throw new SupabaseRestError(`${method} ${path} → ${res.status}`);
		}
		return null;
	}
	const text = await res.text();
	return text ? (JSON.parse(text) as T) : null;
}

/** Like `rest()` but throws `SupabaseRestError` on network/5xx failures. */
async function restStrict<T>(
	env: Env,
	method: string,
	path: string,
	body?: unknown,
	query?: Record<string, string>
): Promise<T | null> {
	return rest<T>(env, method, path, body, query, { strict: true });
}

/**
 * GET every row of a query that can outgrow PostgREST's max-rows setting
 * (Supabase default 1000): one unbounded GET silently returns only the
 * first page. `query.order` MUST be a unique column so the pages are stable.
 * Throws when any page fails.
 */
async function restAllPages<T>(env: Env, path: string, query: Record<string, string>): Promise<T[]> {
	const PAGE = 1000;
	const all: T[] = [];
	for (let offset = 0; ; offset += PAGE) {
		const rows =
			(await rest<T[]>(env, 'GET', path, undefined, {
				...query,
				limit: String(PAGE),
				offset: String(offset)
			}, { throwOn: 'any' })) ?? [];
		all.push(...rows);
		// A short page is the last one. (An empty-page probe would cost the
		// every-minute cron one extra request per tick.)
		if (rows.length < PAGE) break;
	}
	return all;
}

/**
 * Fetch all active alert rules. We grab every active rule (not just LINE
 * ones) so the Worker can also create in-app notifications in real time.
 * Metrics requiring fundamentals (rsi, pe_ratio, …) are filtered out by
 * the caller — the Worker only has D1 cached quotes.
 *
 * THROW-ON-ANY-ERROR (P1-6): an empty-rules collapse used to make
 * alert-check exit "ok, 0 rules" through a rotated-key/Supabase outage —
 * a silent alert blackout. The tick's catch now surfaces it (Sentry) and
 * the next minute retries.
 *
 * Paged: rules past PostgREST's first page were never fetched, so they
 * were never evaluated.
 */
export async function getActiveAlertRules(env: Env): Promise<AlertRuleRow[]> {
	return restAllPages<AlertRuleRow>(env, 'alert_rules', {
		is_active: 'eq.true',
		select:
			'id,user_id,symbol,metric,operator,threshold,channels,is_active,cooldown_minutes,one_shot,last_triggered_at,last_evaluated_value,trigger_count',
		order: 'id.asc'
	});
}

/**
 * Distinct symbols currently held across ALL users (active positions only).
 * Drives the dynamic warm list so the cron refreshes exactly what users hold
 * — every user then hits L2 (D1), not L3 (Finnhub). RPC-first (DISTINCT in
 * Postgres; was a full assets-table scan deduped in JS, P1-7/F), falls back
 * to the legacy scan when migration 025 isn't applied. Capped; returns an
 * empty array on any failure (caller falls back to a hardcoded set).
 */
export async function getHeldSymbols(env: Env): Promise<string[]> {
	const rpc = await tryRpc(env, 'held_symbols', {});
	if (Array.isArray(rpc)) {
		return (rpc as { symbol: string }[])
			.map((r) => r.symbol?.toUpperCase())
			.filter((s): s is string => !!s)
			.slice(0, 40);
	}
	const res = await rest<{ symbol: string }[]>(env, 'GET', 'assets', undefined, {
		is_active: 'eq.true',
		select: 'symbol'
	});
	const seen = new Set<string>();
	for (const row of res ?? []) {
		const s = row.symbol?.toUpperCase();
		if (s && !seen.has(s)) seen.add(s);
	}
	return [...seen].slice(0, 40);
}

/** Notification row shape returned to the client (matches the BFF select). */
export type NotificationRow = Record<string, unknown>;

/**
 * Read a user's notifications from Supabase (PostgREST). `unreadOnly` filters
 * to is_read=false. Mirrors `getUnreadNotifications`/`getAllNotifications` in
 * `src/lib/db/alert-rules.ts` — same columns + ordering — so the client
 * consumes the response unchanged.
 */
export async function getNotifications(
	env: Env,
	userId: string,
	unreadOnly: boolean,
	limit = 20
): Promise<NotificationRow[]> {
	const query: Record<string, string> = {
		select:
			'id,symbol,title,message,metric,current_value,threshold_value,is_read,type,severity,created_at,action_url,alert_rule_id',
		user_id: `eq.${userId}`,
		order: 'created_at.desc',
		limit: String(limit)
	};
	if (unreadOnly) query.is_read = 'eq.false';
	const res = await rest<NotificationRow[]>(env, 'GET', 'notifications', undefined, query);
	return res ?? [];
}

/** Watchlist row shape (matches the BFF select). */
export interface WatchlistRow {
	id: string;
	symbol: string;
	name: string | null;
	notes: string | null;
	sort_order: number;
}

/** Read a user's watchlist (PostgREST). Mirrors `getWatchlist` in src/lib/db/watchlist.ts. */
export async function getWatchlist(env: Env, userId: string): Promise<WatchlistRow[]> {
	const res = await rest<WatchlistRow[]>(env, 'GET', 'watchlist', undefined, {
		select: 'id,symbol,name,notes,sort_order',
		user_id: `eq.${userId}`,
		order: 'sort_order.asc'
	});
	return res ?? [];
}

/**
 * Distinct symbols from active alert rules with Worker-evaluable metrics
 * (price, change_percent). Ensures the warm list covers alert-only symbols
 * that no user holds, so those rules get fresh D1 quotes to evaluate against.
 *
 * THROWS when the read fails, so the warm can log a degraded run of its own.
 * A failed read used to be indistinguishable from "nobody has price alerts":
 * the warm quietly dropped every alert-only symbol and still reported success.
 */
export async function getAlertRuleSymbols(env: Env): Promise<string[]> {
	const rows = await restAllPages<{ symbol: string }>(env, 'alert_rules', {
		is_active: 'eq.true',
		metric: 'in.(price,change_percent)',
		select: 'symbol',
		order: 'id.asc'
	});
	const seen = new Set<string>();
	for (const row of rows) {
		const s = row.symbol?.toUpperCase();
		if (s) seen.add(s);
	}
	return [...seen];
}

/** User IDs with email_enabled = true (global email opt-in). KV-cached 60s —
 *  these maps are re-read every minute by the warm/alert ticks and change
 *  at human cadence (P1-8). */
export async function getEmailOptedInUsers(env: Env): Promise<Set<string>> {
	const rows = await cachedJson<{ user_id: string }[]>(env, 'prefs:email-opted-in', async () =>
		rest<{ user_id: string }[]>(env, 'GET', 'user_notification_preferences', undefined, {
			email_enabled: 'eq.true',
			select: 'user_id'
		})
	);
	return new Set((rows ?? []).map((r) => r.user_id));
}

/** 60s KV memo for JSON reads that are re-fetched far more often than they
 *  change. Falls through to the fetcher on any KV miss/blip. */
async function cachedJson<T>(env: Env, key: string, fetcher: () => Promise<T | null>): Promise<T | null> {
	const hit = await kvGet<T>(env, key);
	if (hit !== null) return hit;
	const fresh = await fetcher();
	if (fresh !== null) await kvPut(env, key, fresh, PREFS_CACHE_TTL_SEC);
	return fresh;
}

/**
 * Atomically claim a rule for triggering by setting last_triggered_at only
 * if the cooldown window has elapsed. Returns true if this caller won the
 * claim (rows affected > 0), preventing duplicate notifications from
 * overlapping cron ticks.
 */
export async function tryClaimRule(env: Env, ruleId: string, cooldownMinutes: number): Promise<boolean> {
	const cooldownMs = cooldownMinutes * 60_000;
	const cutoff = new Date(Date.now() - cooldownMs).toISOString();
	// `is_active` is part of the claim: a rule the user paused (or a one-shot
	// an overlapping tick already retired) between the rules fetch and this
	// claim must not fire.
	const res = await rest<unknown[]>(env, 'PATCH',
		`alert_rules?id=eq.${encodeURIComponent(ruleId)}&is_active=is.true&or=(last_triggered_at.is.null,last_triggered_at.lt.${cutoff})`,
		{ last_triggered_at: new Date().toISOString() }
	);
	return !!(res && res.length > 0);
}

/**
 * ALL users with notification preferences. Used by economic-check to send
 * in-app + email alerts to everyone, not just LINE-linked users.
 */
export interface UserNotifPrefs {
	emailEnabled: boolean;
	lineUserId: string | null;
}

export async function getAllUserNotifPrefs(env: Env): Promise<Map<string, UserNotifPrefs>> {
	const rows = await cachedJson<{ user_id: string; email_enabled: boolean; line_user_id: string | null }[]>(
		env,
		'prefs:all-users',
		() =>
			rest<{ user_id: string; email_enabled: boolean; line_user_id: string | null }[]>(
				env, 'GET', 'user_notification_preferences', undefined, {
					select: 'user_id,email_enabled,line_user_id'
				}
			)
	);
	const map = new Map<string, UserNotifPrefs>();
	for (const row of rows ?? []) {
		map.set(row.user_id, {
			emailEnabled: !!row.email_enabled,
			lineUserId: row.line_user_id ?? null
		});
	}
	return map;
}

/** Fetch all users with LINE enabled + linked (line_user_id IS NOT NULL). KV-cached 60s (P1-8). */
export async function getLineLinkedUsers(env: Env): Promise<Map<string, string>> {
	const rows = await cachedJson<LineUserRow[]>(env, 'prefs:line-linked', () =>
		rest<LineUserRow[]>(env, 'GET', 'user_notification_preferences', undefined, {
			line_enabled: 'eq.true',
			line_user_id: 'not.is.null',
			select: 'user_id,line_user_id'
		})
	);
	const map = new Map<string, string>();
	for (const row of rows ?? []) map.set(row.user_id, row.line_user_id);
	return map;
}

/** Telegram-linked row (user_id → chat id). */
interface TelegramUserRow {
	user_id: string;
	telegram_chat_id: string;
}

/** Fetch all users with Telegram enabled + linked. KV-cached (PREFS_CACHE_TTL_SEC — see #218 for the TTL diet). */
export async function getTelegramLinkedUsers(env: Env): Promise<Map<string, string>> {
	const rows = await cachedJson<TelegramUserRow[]>(env, 'prefs:telegram-linked', () =>
		rest<TelegramUserRow[]>(env, 'GET', 'user_notification_preferences', undefined, {
			telegram_enabled: 'eq.true',
			telegram_chat_id: 'not.is.null',
			select: 'user_id,telegram_chat_id'
		})
	);
	const map = new Map<string, string>();
	for (const row of rows ?? []) map.set(row.user_id, row.telegram_chat_id);
	return map;
}

/** Insert a notification row (in-app bell badge). Returns true on success.
 *
 * Migration 017 adds condition, delta_value, delta_percent, channels, insight.
 * Until it is applied, PostgREST rejects inserts carrying the new columns
 * (PGRST204) — so a 400 mentioning them falls back to a legacy-shape insert
 * instead of losing the notification entirely. After 017 the fallback never
 * fires.
 */
export async function createNotification(env: Env, n: NotificationInsert): Promise<boolean> {
	const url = new URL(`${env.SUPABASE_URL}/rest/v1/notifications`);
	async function post(body: unknown): Promise<{ ok: boolean; status: number; text: string }> {
		try {
			const res = await fetch(url.toString(), {
				method: 'POST',
				headers: {
					apikey: env.SUPABASE_SERVICE_KEY,
					Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
					'Content-Type': 'application/json',
					Prefer: 'return=representation'
				},
				body: JSON.stringify(body),
				signal: AbortSignal.timeout(REST_TIMEOUT_MS)
			});
			return { ok: res.ok, status: res.status, text: res.ok ? '' : await res.text() };
		} catch (e) {
			console.error('[supabase-rest] POST notifications threw:', e);
			return { ok: false, status: 0, text: 'network error' };
		}
	}
	const first = await post(n);
	if (first.ok) return true;
	const mentionsNewColumn =
		/PGRST204|delta_value|delta_percent|channels|insight|"condition"/i.test(first.text);
	if (first.status === 400 && mentionsNewColumn) {
		const legacy = { ...n } as Record<string, unknown>;
		delete legacy.condition;
		delete legacy.delta_value;
		delete legacy.delta_percent;
		delete legacy.channels;
		delete legacy.insight;
		const retry = await post(legacy);
		if (retry.ok) {
			console.warn('[supabase-rest] notification inserted without 017 fields — apply migration 017');
			return true;
		}
		console.error(`[supabase-rest] POST notifications legacy retry → ${retry.status}: ${retry.text}`);
		return false;
	}
	console.error(`[supabase-rest] POST notifications → ${first.status}: ${first.text}`);
	return false;
}

/** Patch an alert rule (last_evaluated_value, last_triggered_at, trigger_count). */
export async function updateRule(
	env: Env,
	id: string,
	patch: { last_evaluated_value?: number | null; last_triggered_at?: string; trigger_count?: number }
): Promise<void> {
	await rest(env, 'PATCH', `alert_rules?id=eq.${encodeURIComponent(id)}`, patch);
}

/** Return user_ids with a paid tier (premium or investor). */
export async function getPremiumUserIds(env: Env): Promise<Set<string>> {
	const res = await rest<{ user_id: string }[]>(env, 'GET', 'user_profiles', undefined, {
		subscription_status: 'in.premium,investor',
		select: 'user_id'
	});
	return new Set((res ?? []).map((r) => r.user_id));
}

/** Fetch a single user's subscription_status (defaults to 'free'). */
export async function getUserSubscriptionStatus(env: Env, userId: string): Promise<string> {
	const res = await rest<{ subscription_status: string }[]>(env, 'GET', 'user_profiles', undefined, {
		user_id: `eq.${userId}`,
		select: 'subscription_status'
	});
	return res?.[0]?.subscription_status ?? 'free';
}

/**
 * Same lookup, but throws when the read fails. Gates use this so an outage
 * reads as "unknown" (503) instead of silently downgrading a paying user.
 *
 * Throws on ANY non-2xx, not only 5xx: the incident that motivated this
 * variant was a rotated service key, and Supabase answers a bad key with
 * 401 — which the 5xx-only rule let through as "free".
 */
export async function getUserSubscriptionStatusStrict(env: Env, userId: string): Promise<string> {
	const res = await rest<{ subscription_status: string }[]>(env, 'GET', 'user_profiles', undefined, {
		user_id: `eq.${userId}`,
		select: 'subscription_status'
	}, { throwOn: 'any' });
	return res?.[0]?.subscription_status ?? 'free';
}

/** Fetch a user's Stripe customer id (null if they've never subscribed). Throws when the read fails. */
export async function getUserStripeCustomer(env: Env, userId: string): Promise<string | null> {
	const res = await rest<{ stripe_customer_id: string | null }[]>(env, 'GET', 'user_profiles', undefined, {
		user_id: `eq.${userId}`,
		select: 'stripe_customer_id'
	}, { throwOn: 'any' });
	return res?.[0]?.stripe_customer_id ?? null;
}

/** Resolve a user_id by Stripe customer id (indexed lookup). Throws when the read fails. */
export async function findUserIdByStripeCustomer(env: Env, customerId: string): Promise<string | null> {
	const res = await rest<{ user_id: string }[]>(env, 'GET', 'user_profiles', undefined, {
		stripe_customer_id: `eq.${customerId}`,
		select: 'user_id'
	}, { throwOn: 'any' });
	return res?.[0]?.user_id ?? null;
}

/** Fetch a user's cached profile email ('' when never synced). */
export async function getUserProfileEmail(env: Env, userId: string): Promise<string> {
	const res = await rest<{ email: string | null }[]>(env, 'GET', 'user_profiles', undefined, {
		user_id: `eq.${userId}`,
		select: 'email'
	});
	return res?.[0]?.email ?? '';
}

/** Patch a user_profiles row (Stripe lifecycle sync + Clerk email sync).
 *  Throws on infra failure. */
export async function updateUserProfile(
	env: Env,
	userId: string,
	patch: Partial<{
		subscription_status: string;
		stripe_customer_id: string | null;
		stripe_subscription_id: string | null;
		email: string;
	}>
): Promise<void> {
	await restStrict(env, 'PATCH', `user_profiles?user_id=eq.${encodeURIComponent(userId)}`, patch);
}

// ─── Edge-writes: watchlist CRUD (mirrors src/lib/db/watchlist.ts) ──────────
// (WatchlistRow interface already declared above, next to getWatchlist.)

/** Count a user's watchlist rows (tier-limit check).
 *  HEAD + `Prefer: count=exact` — was a full `select=id` body transfer that
 *  shipped every row just to read `.length` (P1-7/B). */
export async function countWatchlist(env: Env, userId: string): Promise<number> {
	try {
		const res = await fetch(
			`${env.SUPABASE_URL}/rest/v1/watchlist?user_id=eq.${encodeURIComponent(userId)}`,
			{
				method: 'HEAD',
				headers: {
					apikey: env.SUPABASE_SERVICE_KEY,
					Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
					Prefer: 'count=exact'
				},
				signal: AbortSignal.timeout(REST_TIMEOUT_MS)
			}
		);
		if (!res.ok) return 0;
		// Content-Range: "0-4/12" — or "*/0" when the set is empty.
		const total = (res.headers.get('content-range') ?? '').split('/')[1];
		const n = Number(total);
		return Number.isFinite(n) ? n : 0;
	} catch {
		return 0;
	}
}

// ─── Postgres RPC helpers (migration 025) ───────────────────────────────────
// The RPCs collapse multi-call patterns into one round-trip. Each caller
// FALLS BACK to the legacy path when the RPC 404s (migration not yet applied
// via the SQL editor) — so shipping this code is safe in either state.

/** Invoke a Postgres function. Returns null when the RPC is missing (404) or
 *  fails — callers must treat null as "use the legacy path", NOT as data. */
async function tryRpc(env: Env, fn: string, args: Record<string, unknown>): Promise<unknown> {
	try {
		const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
			method: 'POST',
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(args),
			signal: AbortSignal.timeout(REST_TIMEOUT_MS)
		});
		if (!res.ok) return null;
		const text = await res.text();
		return text ? JSON.parse(text) : '';
	} catch {
		return null;
	}
}

/** Batched alert-rule touches (last_evaluated_value + trigger_count bump) —
 *  ONE round-trip per tick instead of one PATCH per rule per minute.
 *  Returns false when the RPC is unavailable → caller uses updateRule loop. */
export interface RuleTouchPatch {
	id: string;
	last_evaluated_value?: number;
	/** bump trigger_count by 1 (crossing-trigger bookkeeping) */
	bump_trigger_count?: boolean;
}

export async function updateRulesBatch(env: Env, patches: RuleTouchPatch[]): Promise<boolean> {
	if (patches.length === 0) return true;
	const result = await tryRpc(env, 'batch_touch_rules', {
		p_patches: patches.map((p) => ({
			id: p.id,
			lev: p.last_evaluated_value ?? null,
			bump: p.bump_trigger_count === true
		}))
	});
	return result !== null;
}

/** Insert a watchlist item appended at the bottom (sort_order = max + 1).
 *  RPC-first (atomic max+1; closes the concurrent-add duplicate-order race,
 *  P1-7/D); falls back to the legacy read-then-insert when migration 025
 *  isn't applied yet. */
export async function insertWatchlistItem(
	env: Env,
	userId: string,
	item: { symbol: string; name: string | null }
): Promise<WatchlistRow | null> {
	const rpcRows = await tryRpc(env, 'add_watchlist_item', {
		p_user_id: userId,
		p_symbol: item.symbol,
		p_name: item.name
	});
	if (Array.isArray(rpcRows) && rpcRows.length > 0) return rpcRows[0] as WatchlistRow;

	const last = await rest<{ sort_order: number }[]>(env, 'GET', 'watchlist', undefined, {
		user_id: `eq.${userId}`,
		select: 'sort_order',
		order: 'sort_order.desc',
		limit: '1'
	});
	const nextOrder = (last?.[0]?.sort_order ?? -1) + 1;
	const rows = await rest<WatchlistRow[]>(env, 'POST', 'watchlist', {
		user_id: userId,
		symbol: item.symbol,
		name: item.name,
		notes: null,
		sort_order: nextOrder
	});
	return rows?.[0] ?? null;
}

/** Remove a watchlist row by symbol. */
export async function deleteWatchlistItem(env: Env, userId: string, symbol: string): Promise<void> {
	await rest(env, 'DELETE', `watchlist?user_id=eq.${encodeURIComponent(userId)}&symbol=eq.${encodeURIComponent(symbol)}`);
}

/** Update a watchlist note by symbol. */
export async function updateWatchlistNote(env: Env, userId: string, symbol: string, notes: string): Promise<void> {
	await rest(env, 'PATCH', `watchlist?user_id=eq.${encodeURIComponent(userId)}&symbol=eq.${encodeURIComponent(symbol)}`, { notes });
}

/** Rewrite sort_order from the given ordered symbol list (index = order).
 *  RPC-first (one UPDATE ... FROM unnest; was N parallel PATCHes, P1-7/E);
 *  falls back to the legacy fan-out when migration 025 isn't applied. */
export async function reorderWatchlist(env: Env, userId: string, symbols: string[]): Promise<void> {
	const rpc = await tryRpc(env, 'reorder_watchlist', {
		p_user_id: userId,
		p_symbols: symbols
	});
	if (rpc !== null) return;
	await Promise.all(
		symbols.map((sym, i) =>
			rest(env, 'PATCH', `watchlist?user_id=eq.${encodeURIComponent(userId)}&symbol=eq.${encodeURIComponent(sym)}`, {
				sort_order: i
			})
		)
	);
}

// ─── Edge-writes: alert-rule CRUD (mirrors src/lib/db/alert-rules.ts) ───────

/** User-facing rule rows (client cache shape; distinct from the cron AlertRuleRow). */
export type UserAlertRuleRow = Record<string, unknown>;

/**
 * All of a user's rules, newest-first (mirrors getAllAlertRules).
 *
 * THROWS when the read fails. The callers enforce tier caps against this
 * list, so "could not read" must not collapse into "the user has no rules" —
 * that handed out unlimited rules during a Supabase blip.
 */
export async function getAllUserAlertRules(env: Env, userId: string): Promise<UserAlertRuleRow[]> {
	const res = await rest<UserAlertRuleRow[]>(env, 'GET', 'alert_rules', undefined, {
		user_id: `eq.${userId}`,
		select:
			'id,user_id,symbol,metric,operator,threshold,channels,cooldown_minutes,is_active,trigger_count,last_triggered_at,last_evaluated_value,created_at',
		order: 'created_at.desc'
	}, { throwOn: 'any' });
	return res ?? [];
}

/** Insert a rule (defaults mirror createAlertRule). */
export async function insertAlertRule(
	env: Env,
	userId: string,
	rule: {
		symbol: string;
		metric: string;
		operator: string;
		threshold: number;
		channels: string[];
		cooldown_minutes: number;
		one_shot?: boolean;
	}
): Promise<UserAlertRuleRow | null> {
	const rows = await rest<UserAlertRuleRow[]>(env, 'POST', 'alert_rules', {
		user_id: userId,
		symbol: rule.symbol,
		metric: rule.metric,
		operator: rule.operator,
		threshold: rule.threshold,
		channels: rule.channels,
		cooldown_minutes: rule.cooldown_minutes,
		one_shot: rule.one_shot === true,
		is_active: true,
		trigger_count: 0
	});
	return rows?.[0] ?? null;
}

/**
 * Patch a rule. Mirrors updateAlertRule: resetting last_evaluated_value when
 * threshold/operator changes (so crossing detection re-seeds). Fields are
 * whitelisted to the updatable set.
 */
export async function updateAlertRuleRow(
	env: Env,
	userId: string,
	id: string,
	updates: Partial<{
		is_active: boolean;
		threshold: number;
		operator: string;
		channels: string[];
		cooldown_minutes: number;
	}>
): Promise<UserAlertRuleRow | null> {
	const patch: Record<string, unknown> = { ...updates };
	if (updates.threshold !== undefined || updates.operator !== undefined) {
		patch.last_evaluated_value = null;
	}
	const rows = await rest<UserAlertRuleRow[]>(
		env,
		'PATCH',
		`alert_rules?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(userId)}`,
		patch
	);
	return rows?.[0] ?? null;
}

/** Seed a rule's last_evaluated_value (crossing-rule bootstrap). */
export async function seedEvaluatedValue(env: Env, userId: string, id: string, value: number): Promise<void> {
	await rest(env, 'PATCH', `alert_rules?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(userId)}`, {
		last_evaluated_value: value
	});
}

/**
 * Delete a rule by id. Resolves false when nothing was deleted (not the
 * user's rule, or the request failed): the route used to answer ok either
 * way, leaving a rule the user had "deleted" armed and firing.
 */
export async function deleteAlertRuleRow(env: Env, userId: string, id: string): Promise<boolean> {
	const res = await rest<unknown[]>(
		env,
		'DELETE',
		`alert_rules?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(userId)}`
	);
	return Array.isArray(res) && res.length > 0;
}
/**
 * Prune old notifications (daily housekeeping): read older than 90 days,
 * unread older than 30 days (unread stay visible longer, but eventually go
 * too — the table is append-only otherwise and grows unbounded per user).
 */
// ─── Quota monitoring (owner /ops + LINE alerts) ─────────────────────

export interface QuotaUsage {
	/** Successful email sends today (UTC). */
	emailToday: number;
	/** LINE pushes this calendar month. */
	lineMonth: number;
	/** Top consumers by send volume (bounded row fetch, grouped in JS). */
	topEmail: Array<{ user_id: string; n: number }>;
	topLine: Array<{ user_id: string; n: number }>;
}

/**
 * Aggregate the two send ledgers for the /ops dashboard + the owner quota
 * guard. Bounded fetches (a day of email rows / a month of LINE rows) —
 * at launch scale these are dozens of rows; at ~50k/month email the day
 * slice is still ~1.6k rows, well inside one REST page (fail-soft to zeros).
 */
export async function readQuotaUsage(env: Env): Promise<QuotaUsage | null> {
	const todayStart = new Date().toISOString().slice(0, 10);
	const monthStart = `${todayStart.slice(0, 7)}-01`;
	try {
		const [emailRows, lineRows] = await Promise.all([
			rest<unknown[]>(env, 'GET', `email_logs?select=user_id&sent_at=gte.${todayStart}&limit=10000`).catch(() => null),
			rest<unknown[]>(env, 'GET', `line_logs?select=user_id&sent_at=gte.${monthStart}&limit=10000`).catch(() => null)
		]);
		const email = (emailRows ?? []) as Array<{ user_id?: string }>;
		const line = (lineRows ?? []) as Array<{ user_id?: string }>;
		const top = (rows: Array<{ user_id?: string }>) => {
			const m = new Map<string, number>();
			for (const r of rows) {
				const u = r.user_id ?? 'unknown';
				m.set(u, (m.get(u) ?? 0) + 1);
			}
			return [...m.entries()]
				.map(([user_id, n]) => ({ user_id, n }))
				.sort((a, b) => b.n - a.n)
				.slice(0, 5);
		};
		return {
			emailToday: email.length,
			lineMonth: line.length,
			topEmail: top(email),
			topLine: top(line)
		};
	} catch (e) {
		console.error('[quota] readQuotaUsage failed:', e);
		return null;
	}
}

export async function pruneNotifications(env: Env): Promise<void> {
	const cutoff = (days: number) =>
		new Date(Date.now() - days * 86_400_000).toISOString();
	// Digest rows are ephemeral day-summaries (the email is the record) — a
	// 3-day TTL keeps the notifications list from stacking one "Today's
	// Movers" per weekday forever.
	await rest(env, 'DELETE', `notifications?type=eq.daily_digest&created_at=lt.${cutoff(3)}`).catch(() => {});
	// Badge hygiene: unread older than 7 days reads itself — the bell counts
	// only recent events while the rows stay listable until the deletes below.
	await rest(env, 'PATCH', `notifications?is_read=eq.false&created_at=lt.${cutoff(7)}`, { is_read: true }).catch(() => {});
	// PostgREST DELETE with filters — empty body, matching rows removed.
	await rest(env, 'DELETE', `notifications?is_read=eq.true&created_at=lt.${cutoff(90)}`);
	await rest(env, 'DELETE', `notifications?is_read=eq.false&created_at=lt.${cutoff(30)}`);
}

/**
 * PDPA s.25 retention jobs (docs/PDPA/retention-schedule.md):
 * email_logs 90d, ai_user_usage lifetime ledger 1y — plus price_history 180d
 * (a row per held symbol per 5 market minutes = unbounded growth; sparklines
 * only render a short trailing window, P2-6).
 */
export async function pruneRetention(env: Env): Promise<void> {
	const cutoff = (days: number) =>
		new Date(Date.now() - days * 86_400_000).toISOString();
	await rest(env, 'DELETE', `email_logs?sent_at=lt.${cutoff(90)}`).catch(() => {});
	await rest(env, 'DELETE', `ai_user_usage?last_used_at=lt.${cutoff(365)}`).catch(() => {});
	await rest(env, 'DELETE', `price_history?recorded_at=lt.${cutoff(180)}`).catch(() => {});
	// Idempotency keys are single-use replay markers (migration 026) — a week
	// is far beyond any plausible retry window. Swallowed when the table is
	// absent (pre-migration).
	await rest(env, 'DELETE', `idempotency_keys?created_at=lt.${cutoff(7)}`).catch(() => {});
}

// ─── Edge-reads: trades / equity (byte-compatible with the BFF routes) ─────

/**
 * A user's active positions + closed trades for ONE symbol (stock-detail
 * chart markers). Mirrors `/api/trades` exactly: positions newest-first,
 * closed trades newest-first capped at 200, same column selects.
 */
export async function getSymbolTrades(
	env: Env,
	userId: string,
	symbol: string
): Promise<{ positions: Record<string, unknown>[]; closedTrades: Record<string, unknown>[] }> {
	const [positions, closedTrades] = await Promise.all([
		rest<Record<string, unknown>[]>(env, 'GET', 'assets', undefined, {
			user_id: `eq.${userId}`,
			symbol: `eq.${symbol}`,
			is_active: 'eq.true',
			select: 'id,symbol,name,quantity,average_cost,strategy_id,stop_loss,take_profit,created_at',
			order: 'created_at.desc'
		}),
		rest<Record<string, unknown>[]>(env, 'GET', 'closed_trades', undefined, {
			user_id: `eq.${userId}`,
			symbol: `eq.${symbol}`,
			select: 'id,symbol,entry_price,exit_price,quantity,pnl,pnl_percent,closed_at,strategy_id',
			order: 'closed_at.desc',
			limit: '200'
		})
	]);
	return { positions: positions ?? [], closedTrades: closedTrades ?? [] };
}

// ─── Edge-reads: full portfolio load (mirrors src/lib/db/assets.ts) ─────────

/** Wallet row shape (mirrors the BFF select). */
export interface WalletSettingsRow {
	id: string;
	user_id: string;
	cash_balance: number;
	currency: string;
}

/**
 * Pass `strict` when the caller must tell "no rows" from "read failed". The
 * default collapses a failed request into an empty result — fine for
 * best-effort reads, wrong for the portfolio load, where it rendered a
 * paying user's account as $0 cash and no positions (the `degraded` flag the
 * handler sets in its catch blocks could never fire, because nothing threw).
 */
export interface StrictRead {
	strict?: true;
}

/** Fetch a user's wallet settings (null if they've never had one). */
export async function getWalletSettings(
	env: Env,
	userId: string,
	opts: StrictRead = {}
): Promise<WalletSettingsRow | null> {
	const res = await rest<WalletSettingsRow[]>(env, 'GET', 'wallet_settings', undefined, {
		user_id: `eq.${userId}`,
		select: 'id,user_id,cash_balance,currency'
	}, opts.strict ? { throwOn: 'any' } : undefined);
	return res?.[0] ?? null;
}

/**
 * Active positions, newest-first (mirrors getActiveAssets). Selects the full
 * column set the BFF returns so the /assets mirror is byte-for-byte identical.
 */
export async function getActiveAssets(
	env: Env,
	userId: string,
	opts: StrictRead = {}
): Promise<Record<string, unknown>[]> {
	const res = await rest<Record<string, unknown>[]>(env, 'GET', 'assets', undefined, {
		user_id: `eq.${userId}`,
		is_active: 'eq.true',
		select:
			'id,symbol,name,quantity,average_cost,asset_type,strategy_id,stop_loss,take_profit,is_active,created_at,updated_at',
		order: 'created_at.desc'
	}, opts.strict ? { throwOn: 'any' } : undefined);
	return res ?? [];
}

/**
 * A user's recent closed trades, newest-first (mirrors getClosedTrades).
 */
export async function getClosedTrades(
	env: Env,
	userId: string,
	limit = 50,
	opts: StrictRead = {}
): Promise<Record<string, unknown>[]> {
	const res = await rest<Record<string, unknown>[]>(env, 'GET', 'closed_trades', undefined, {
		user_id: `eq.${userId}`,
		select: 'id,symbol,entry_price,exit_price,quantity,pnl,pnl_percent,closed_at,strategy_id,asset_id',
		order: 'closed_at.desc',
		limit: String(limit)
	}, opts.strict ? { throwOn: 'any' } : undefined);
	return res ?? [];
}

/** A user's strategies (mirrors getStrategies — no order, as in the BFF). */
export async function getStrategies(
	env: Env,
	userId: string,
	opts: StrictRead = {}
): Promise<Record<string, unknown>[]> {
	const res = await rest<Record<string, unknown>[]>(env, 'GET', 'strategies', undefined, {
		user_id: `eq.${userId}`,
		select: 'id,name,description,color'
	}, opts.strict ? { throwOn: 'any' } : undefined);
	return res ?? [];
}

/**
 * A user's balance ledger entries, newest-first (mirrors getBalanceEntries).
 */
export async function getBalanceEntries(
	env: Env,
	userId: string,
	limit = 100
): Promise<Record<string, unknown>[]> {
	const res = await rest<Record<string, unknown>[]>(env, 'GET', 'balance_entries', undefined, {
		user_id: `eq.${userId}`,
		select: 'id,date,balance,type,amount,note',
		order: 'date.desc',
		limit: String(limit)
	});
	return res ?? [];
}

/**
 * A user's notification preferences (mirrors getPreferences in
 * src/lib/db/notification-preferences.ts). The BFF auto-creates the row via
 * ensurePreferences on a miss; the Worker mirror is read-only so it returns
 * the default-shaped row instead of INSERTing (writes stay on the BFF).
 *
 * THROWS when the read fails. A failed read used to return the same
 * default-shaped row as a genuine miss, so a Supabase blip showed a linked
 * user "not linked, everything off" with a 200 — the client accepts a 200
 * without falling back to the BFF.
 */
export async function getNotificationPreferences(
	env: Env,
	userId: string
): Promise<Record<string, unknown>> {
	const res = await rest<Record<string, unknown>[]>(env, 'GET', 'user_notification_preferences', undefined, {
		user_id: `eq.${userId}`,
		select:
			'user_id,line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,pending_link_code,pending_link_expires,telegram_enabled,telegram_chat_id,telegram_linked_at'
	}, { throwOn: 'any' });
	if (res?.[0]) return res[0];
	return {
		user_id: userId,
		line_enabled: false,
		line_user_id: null,
		line_linked_at: null,
		email_enabled: false,
		email_digest_enabled: false,
		pending_link_code: null,
		pending_link_expires: null,
		telegram_enabled: false,
		telegram_chat_id: null,
		telegram_linked_at: null
	};
}
