import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';
import { randomInt } from 'node:crypto';

/**
 * WhatsApp linking — "flow B", no webhook:
 *   POST   { phone } → send a 6-digit code via the `verification_code` template
 *   PUT    { code }  → verify in-app and link the phone atomically
 *   DELETE          → unlink
 */
const phoneSchema = z.object({ phone: z.string().min(7).max(24) });
const codeSchema = z.object({ code: z.string().regex(/^\d{6}$/) });

/** POST — request a verification code for a phone number. */
export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const parsed = phoneSchema.safeParse(await event.request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: 'phone_invalid' }, { status: 400 });

	const { normalizePhone, isWhatsappConfigured, sendVerificationCode } = await import('@/lib/server/whatsapp');
	const phone = normalizePhone(parsed.data.phone);
	if (!phone) return Response.json({ error: 'phone_invalid' }, { status: 400 });

	if (!isWhatsappConfigured()) {
		return Response.json({ error: 'whatsapp_not_configured' }, { status: 503 });
	}

	// 6-digit CSPRNG code (same generator as the LINE flow), 10-min expiry.
	const code = String(randomInt(100000, 1000000));

	const { storeWhatsappCode, clearWhatsappCode } = await import('@/lib/db/notification-preferences');
	await storeWhatsappCode(userId, phone, code);

	const sent = await sendVerificationCode(phone, code);
	if (!sent.ok) {
		// A stored code that was never delivered is unusable — clear it so a
		// retry doesn't sit on a phantom pending state.
		await clearWhatsappCode(userId).catch(() => {});
		return Response.json({ error: 'send_failed' }, { status: 502 });
	}

	console.log(`[whatsapp] code sent to ${phone.replace(/^(\+\d{2})[\s\S]*(\d{4})$/, '$1•••••$2')}`);
	return Response.json({ ok: true, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() });
};

/** PUT — verify the code and link the phone. */
export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const parsed = codeSchema.safeParse(await event.request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: 'code_invalid' }, { status: 400 });

	const { verifyWhatsappCode } = await import('@/lib/db/notification-preferences');
	const result = await verifyWhatsappCode(userId, parsed.data.code);
	if (!result.ok) {
		const status = result.reason === 'db_error' ? 500 : result.reason === 'phone_in_use' ? 409 : 400;
		return Response.json({ error: result.reason }, { status });
	}
	return Response.json({ ok: true });
};

/** DELETE — unlink WhatsApp. */
export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const { unlinkWhatsappAccount } = await import('@/lib/db/notification-preferences');
	await unlinkWhatsappAccount(userId);
	return Response.json({ ok: true });
};
