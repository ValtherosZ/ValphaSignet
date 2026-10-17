import type { RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';

/**
 * `GET /api/admin/ops/user/[userId]` — per-user drill-down for the /ops
 * dashboard's channel detail dialog. Admin-gated like /api/admin/ops
 * (signed-in Clerk id must be in ADMIN_USER_IDS).
 *
 * Fail-soft per section (a broken ledger degrades to null, not a 500):
 *   prefs    — channel opt-in/link state
 *   sends    — per-channel ledger counts (today / 7d / last) from
 *              email_logs · line_logs · telegram_logs
 *   push     — registered devices (push_subscriptions)
 *   rules    — their alert rules with channel mix
 *   recent   — last 5 delivered notifications with the channels array
 *
 * (from() as any — supabase-js generic resolution on this Database shape
 * requires per-call casts; same reason email.ts does this.)
 */
export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const me = await getAuthUserId(event);
	if (!me) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const admins = (env.ADMIN_USER_IDS || '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	if (!admins.includes(me)) return Response.json({ error: 'forbidden' }, { status: 403 });

	const target = event.params.userId;
	if (!target || !/^[a-zA-Z0-9_-]{10,64}$/.test(target)) {
		return Response.json({ error: 'invalid_user_id' }, { status: 400 });
	}

	const { supabaseAdmin } = await import('@/lib/db/supabase-client');
	const any = supabaseAdmin as any;

	const todayPrefix = new Date().toISOString().slice(0, 10);
	const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();

	// --- Preference / link state ---
	let prefs: {
		line: { enabled: boolean; linked: boolean; since: string | null };
		telegram: { enabled: boolean; linked: boolean; since: string | null };
		email: { enabled: boolean; digest: boolean };
	} | null = null;
	try {
		const { data } = await any
			.from('user_notification_preferences')
			.select(
				'line_enabled,line_user_id,line_linked_at,email_enabled,email_digest_enabled,telegram_enabled,telegram_chat_id,telegram_linked_at'
			)
			.eq('user_id', target)
			.maybeSingle();
		if (data) {
			prefs = {
				line: { enabled: !!data.line_enabled, linked: !!data.line_user_id, since: data.line_linked_at ?? null },
				telegram: { enabled: !!data.telegram_enabled, linked: !!data.telegram_chat_id, since: data.telegram_linked_at ?? null },
				email: { enabled: !!data.email_enabled, digest: !!data.email_digest_enabled }
			};
		}
	} catch {
		/* null section */
	}

	// --- Per-channel ledger stats (today / 7d / last), server-filtered ---
	async function channelSends(table: string) {
		try {
			const { data } = await any.from(table).select('sent_at').eq('user_id', target);
			const mine: string[] = (data ?? []).map((r: { sent_at: string }) => r.sent_at).sort();
			return {
				today: mine.filter((t) => t >= todayPrefix).length,
				week: mine.filter((t) => t >= weekAgo).length,
				last: mine.length ? mine[mine.length - 1] : null
			};
		} catch {
			return null;
		}
	}

	const [emailSends, lineSends, telegramSends] = await Promise.all([
		channelSends('email_logs'),
		channelSends('line_logs'),
		channelSends('telegram_logs')
	]);

	// --- Push devices ---
	let push: Array<{ platform: string; created_at: string; last_used_at: string | null }> | null = null;
	try {
		const { data } = await any
			.from('push_subscriptions')
			.select('platform,created_at,last_used_at')
			.eq('user_id', target);
		push = data ?? null;
	} catch {
		/* null section */
	}

	// --- Their alert rules ---
	let rules: Array<{
		symbol: string;
		metric: string;
		operator: string;
		threshold: number;
		channels: string[];
		is_active: boolean;
		trigger_count: number;
		last_triggered_at: string | null;
	}> | null = null;
	try {
		const { data } = await any
			.from('alert_rules')
			.select('symbol,metric,operator,threshold,channels,is_active,trigger_count,last_triggered_at')
			.eq('user_id', target)
			.order('created_at', { ascending: false });
		rules = data ?? null;
	} catch {
		/* null section */
	}

	// --- Recent deliveries ---
	let recent: Array<{
		created_at: string;
		symbol: string;
		title: string;
		type: string;
		channels: string[];
	}> | null = null;
	try {
		const { data } = await any
			.from('notifications')
			.select('created_at,symbol,title,type,channels')
			.eq('user_id', target)
			.order('created_at', { ascending: false })
			.limit(5);
		recent = data ?? null;
	} catch {
		/* null section */
	}

	return Response.json({
		ok: true,
		userId: target,
		prefs,
		sends: { email: emailSends, line: lineSends, telegram: telegramSends },
		push,
		rules,
		recent
	});
};
