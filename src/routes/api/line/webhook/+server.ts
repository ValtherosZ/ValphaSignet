import type { RequestHandler } from '@sveltejs/kit';

/**
 * LINE Messaging API webhook endpoint.
 *
 * SECURITY: This endpoint does NOT use Clerk auth.
 * Instead, it verifies the X-Line-Signature header using HMAC-SHA256
 * with the LINE channel secret. Requests from anyone except LINE's servers
 * are rejected.
 *
 * Supported events:
 *   - follow:    user added the OA as a friend → send welcome + instructions
 *   - message:   user sent a text → if it matches a pending link code, link account
 *   - unfollow:  user blocked the OA → unlink LINE account
 */
export const POST: RequestHandler = async (event) => {
	const { verifySignature, replyMessage } = await import('@/lib/server/line');

	const body = await event.request.text();
	const signature = event.request.headers.get('x-line-signature') || '';

	if (!verifySignature(body, signature)) {
		return Response.json({ error: 'Invalid signature' }, { status: 401 });
	}

	let payload: any;
	try {
		payload = JSON.parse(body);
	} catch {
		return Response.json({ error: 'Invalid JSON' }, { status: 400 });
	}

	const events: any[] = payload.events || [];
	const {
		getByLinkCode,
		linkLineAccount,
		getByLineUserId,
		unlinkLineAccount,
	} = await import('@/lib/db/notification-preferences');
	const { sendText } = await import('@/lib/server/line');

	for (const ev of events) {
		const lineUserId = ev.source?.userId;
		if (!lineUserId) continue;

		switch (ev.type) {
			case 'follow': {
				await replyMessage(ev.replyToken, [
					{
						type: 'text',
						text: 'Welcome to ValphaSignet Alerts! Send your 6-digit verification code from the Settings page to link your account.',
					},
				]);
				break;
			}

			case 'message': {
				if (ev.message?.type !== 'text') break;
				const code = ev.message.text.trim();
				if (!/^\d{6}$/.test(code)) break;

				const prefs = await getByLinkCode(code);
				if (!prefs) {
					await replyMessage(ev.replyToken, [
						{ type: 'text', text: 'Invalid or expired code. Please generate a new one from Settings.' },
					]);
					break;
				}

				await linkLineAccount(prefs.user_id, lineUserId);
				await replyMessage(ev.replyToken, [
					{ type: 'text', text: 'Account linked successfully! You will now receive stock alerts via LINE.' },
				]);
				break;
			}

			case 'unfollow': {
				const prefs = await getByLineUserId(lineUserId);
				if (prefs) {
					await unlinkLineAccount(prefs.user_id);
				}
				break;
			}
		}
	}

	return Response.json({ ok: true });
};
