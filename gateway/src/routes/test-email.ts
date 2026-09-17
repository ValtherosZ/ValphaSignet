/**
 * `GET /test-email?to=napath8899@gmail.com` (authed) — sends a test
 * alert email with the new logo header (`renderHeader()`) to the
 * specified address (or the authenticated Clerk user's email).
 *
 * Returns per-recipient delivery results.
 */
import type { Env } from '../env';
import { getEmailOptedInUsers } from '../lib/supabase-rest';
import { getUserEmail, sendAlertEmail } from '../lib/email-push';

export async function handleTestEmail(env: Env, search: URLSearchParams): Promise<Response> {
	const toOverride = search.get('to') || undefined;

	// Resolve recipients: explicit `to=` param, otherwise all email-opted-in users.
	const recipients: { userId: string; to: string }[] = [];

	if (toOverride) {
		recipients.push({ userId: 'test', to: toOverride });
	} else {
		const optedIn = await getEmailOptedInUsers(env);
		for (const userId of optedIn) {
			const email = await getUserEmail(env, userId);
			if (email) recipients.push({ userId, to: email });
		}
	}

	if (recipients.length === 0) {
		return Response.json({ ok: false, error: 'No email recipients found (pass ?to=email@example.com to test)' });
	}

	const sampleAlert = {
		to: '',
		symbol: 'NVDA',
		title: 'Test Alert — Real Photo Logo',
		message: 'This is a delivery test confirming the new logo header (logo-square.png) now appears in alert emails sent from the Worker.',
		severity: 'warning' as const,
		actionPath: '/stock/NVDA',
		companyName: 'NVIDIA Corporation',
		sector: 'Semiconductors',
		price: 207.37,
		changePercent: -2.21,
		insight: 'Test email delivery complete — the logo-square.png header now renders correctly in alert emails.'
	};

	const results: { to: string; sent: boolean; error?: string }[] = [];

	for (const r of recipients) {
		try {
			const ok = await sendAlertEmail(env, { ...sampleAlert, to: r.to });
			results.push({ to: r.to, sent: ok });
		} catch (e) {
			results.push({ to: r.to, sent: false, error: e instanceof Error ? e.message : String(e) });
		}
	}

	const sentCount = results.filter((r) => r.sent).length;
	console.log(`[test-email] ${results.length} recipient(s) | sent: ${sentCount}`);

	return Response.json({ ok: true, recipients: results.length, sent: sentCount, results });
}
