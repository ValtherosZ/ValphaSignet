import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';
import { getUserEmail } from '@/lib/server/clerk-user';
import { sendSupportEmail } from '$lib/email';

/**
 * `POST /api/support` — in-app "Report a problem" submissions (nav popup).
 * Body: `{ message: string, name?: string }`.
 *
 * The sender's email is resolved server-side from the signed-in Clerk user
 * (never client-supplied), so replies always reach the real account.
 */
export const POST: RequestHandler = async (event) => {
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const body = await event.request.json().catch(() => ({}));
	const message = typeof body.message === 'string' ? body.message.trim() : '';
	const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 80) : 'App user';

	if (message.length < 10 || message.length > 4000) {
		return Response.json({ error: 'Message must be between 10 and 4000 characters.' }, { status: 400 });
	}

	const email = await getUserEmail(userId);
	if (!email) {
		return Response.json({ error: 'No email address on file for your account.' }, { status: 400 });
	}

	// "Priority support" is an Investor perk — flag the report so the owner
	// can triage it first in their inbox.
	const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
	const tier = await getSubscriptionStatus(userId).catch(() => 'free');

	const result = await sendSupportEmail({
		name,
		email,
		topic: 'Problem report (in-app)',
		message,
		priority: tier === 'investor',
		tierLabel: tier
	});

	if (result.error) {
		console.error('[api/support] send failed:', result.error);
		return Response.json({ error: 'Failed to send your report. Try again or use the support page.' }, { status: 500 });
	}

	return Response.json({ ok: true, skipped: result.skipped === true });
};
