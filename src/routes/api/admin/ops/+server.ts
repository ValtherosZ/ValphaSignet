import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

/**
 * `GET /api/admin/ops` — feeds the /ops dashboard. Admin-gated server-side:
 * the signed-in Clerk userId must be in ADMIN_USER_IDS (mirrors the
 * gateway's adminOnly gate).
 *
 * Aggregates two sources, each fail-soft so a partial outage degrades the
 * dashboard to "unknown" sections instead of a 500:
 *   1. Gateway `/ops-stats` (warm heartbeat, quotes freshness, cron-stamp
 *      ages, AI insight counts) — INTERNAL_API_SECRET bearer.
 *   2. Supabase: email_logs today (vs the Resend free-tier 100/day cap),
 *      notification-preference opt-ins, tier mix, notifications by type.
 */
const RESEND_FREE_DAILY = 100;

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const admins = (env.ADMIN_USER_IDS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	if (!admins.includes(userId)) return Response.json({ error: 'forbidden' }, { status: 403 });

	// --- Gateway metrics ---
	let worker: unknown = null;
	const base = (env.WORKER_URL || env.VITE_WORKER_URL || '').replace(/\/+$/, '');
	if (base && env.INTERNAL_API_SECRET) {
		try {
			const res = await fetch(`${base}/ops-stats`, {
				headers: { Authorization: `Bearer ${env.INTERNAL_API_SECRET}` },
				signal: AbortSignal.timeout(10_000)
			});
			if (res.ok) worker = await res.json();
		} catch {
			/* dashboard shows unknown */
		}
	}

	// --- Supabase metrics (fail-soft per section) ---
	const { supabaseAdmin } = await import('@/lib/db/supabase-client');
	const db = supabaseAdmin as unknown as {
		from: (t: string) => {
			select: (q: string, o?: { count?: 'exact'; head?: boolean }) => Promise<{
				data: unknown;
				count: number | null;
				error: { message: string } | null;
			}>;
		};
	};
	const todayPrefix = new Date().toISOString().slice(0, 10);

	async function countRows(table: string, select: string): Promise<unknown[] | null> {
		try {
			const { data, error } = await db.from(table).select(select);
			return error ? null : ((data ?? []) as unknown[]);
		} catch {
			return null;
		}
	}

	const [emailRows, prefRows, profileRows, notifRows, lineRows] = await Promise.all([
		countRows('email_logs', 'user_id,alert_rule_id,sent_at'),
		countRows('user_notification_preferences', 'email_enabled,email_digest_enabled,line_user_id'),
		countRows('user_profiles', 'subscription_status,email,stripe_customer_id,created_at'),
		countRows('notifications', 'type,created_at'),
		countRows('line_logs', 'user_id,sent_at')
	]);

	let emails = null;
	if (emailRows) {
		const today = emailRows.filter(
			(r) => String((r as { sent_at?: string }).sent_at ?? '').slice(0, 10) === todayPrefix
		);
		emails = {
			today: today.length,
			alert: today.filter((r) => (r as { alert_rule_id?: string | null }).alert_rule_id != null)
				.length,
			economic: today.filter((r) => (r as { alert_rule_id?: string | null }).alert_rule_id == null)
				.length,
			// Digest sends bypass email_logs — the count understates reality by
			// the digest batch; surfaced on the dashboard as a footnote.
			cap: RESEND_FREE_DAILY
		};
	}

	let prefs = null;
	if (prefRows) {
		prefs = {
			emailOptedIn: prefRows.filter((r) => (r as { email_enabled?: boolean }).email_enabled)
				.length,
			digestOptedIn: prefRows.filter((r) => (r as { email_digest_enabled?: boolean }).email_digest_enabled)
				.length,
			lineLinked: prefRows.filter((r) => (r as { line_user_id?: string | null }).line_user_id != null)
				.length,
			total: prefRows.length
		};
	}

	let tiers = null;
	if (profileRows) {
		const mix: Record<string, number> = {};
		for (const r of profileRows) {
			const s = (r as { subscription_status?: string }).subscription_status ?? 'free';
			mix[s] = (mix[s] ?? 0) + 1;
		}
		tiers = mix;
	}

	let notifications = null;
	if (notifRows) {
		const today = notifRows.filter(
			(r) => String((r as { created_at?: string }).created_at ?? '').slice(0, 10) === todayPrefix
		);
		const byType: Record<string, number> = {};
		for (const r of today) {
			const t = (r as { type?: string }).type ?? 'other';
			byType[t] = (byType[t] ?? 0) + 1;
		}
		notifications = { today: today.length, byType };
	}

	// Users & plans — the /ops user-management card (email from the cached
	// profile, tier, Stripe link, today's email + this month's LINE sends
	// joined from the ledgers). Paying users sort first.
	let users = null;
	if (profileRows) {
		const monthPrefix = todayPrefix.slice(0, 7);
		const emailBy = new Map<string, number>();
		for (const r of emailRows ?? []) {
			const row = r as { user_id?: string; sent_at?: string };
			if (String(row.sent_at ?? '').slice(0, 10) === todayPrefix && row.user_id) {
				emailBy.set(row.user_id, (emailBy.get(row.user_id) ?? 0) + 1);
			}
		}
		const lineBy = new Map<string, number>();
		for (const r of lineRows ?? []) {
			const row = r as { user_id?: string; sent_at?: string };
			if (String(row.sent_at ?? '').slice(0, 7) === monthPrefix && row.user_id) {
				lineBy.set(row.user_id, (lineBy.get(row.user_id) ?? 0) + 1);
			}
		}
		const tierRank: Record<string, number> = { investor: 0, premium: 1, free: 2 };
		users = profileRows
			.map((r) => {
				const row = r as {
					user_id?: string;
					subscription_status?: string;
					email?: string | null;
					stripe_customer_id?: string | null;
					created_at?: string;
				};
				return {
					userId: row.user_id ?? '',
					email: row.email ?? '(no cached email)',
					tier: row.subscription_status ?? 'free',
					stripe: !!row.stripe_customer_id,
					created: row.created_at ?? null,
					emailsToday: emailBy.get(row.user_id ?? '') ?? 0,
					lineMonth: lineBy.get(row.user_id ?? '') ?? 0
				};
			})
			.sort(
				(a, b) =>
					(tierRank[a.tier] ?? 3) - (tierRank[b.tier] ?? 3) || b.lineMonth - a.lineMonth
			);
	}

	return Response.json({
		ok: true,
		ts: new Date().toISOString(),
		worker,
		emails,
		prefs,
		tiers,
		notifications,
		users,
		adminId: admins[0] ?? null
	});
};
