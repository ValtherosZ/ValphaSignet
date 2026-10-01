import type { RequestHandler } from '@sveltejs/kit';

/**
 * LINE Messaging API webhook endpoint.
 *
 * SECURITY: This endpoint does NOT use Clerk auth. It verifies the
 * X-Line-Signature header (HMAC-SHA256 over the raw body, constant-time)
 * with the LINE channel secret — only LINE's servers can pass. All logic
 * lives in `@/lib/server/line-webhook` (unit-tested with injected deps);
 * this adapter only wires the real implementations.
 *
 * Supported events:
 *   - follow:    user added the OA as a friend → welcome + instructions
 *   - message:   user sent a text → 6-digit link code → atomic account link
 *   - unfollow:  user blocked the OA → unlink LINE account
 */
export const POST: RequestHandler = async (event) => {
	const { handleLineWebhook } = await import('@/lib/server/line-webhook');
	const { verifySignature, replyMessage, hasLineSecret } = await import('@/lib/server/line');
	const {
		getByLinkCode,
		linkLineAccount,
		getByLineUserId,
		unlinkLineAccount,
	} = await import('@/lib/db/notification-preferences');

	// Raw body FIRST — the signature is computed over the exact bytes received.
	const body = await event.request.text();
	const signature = event.request.headers.get('x-line-signature') || '';

	const result = await handleLineWebhook(
		{ body, signature },
		{
			secretConfigured: hasLineSecret,
			verify: verifySignature,
			reply: replyMessage,
			getByLinkCode,
			linkLineAccount,
			getByLineUserId,
			unlinkLineAccount
		}
	);

	return Response.json(result.json, { status: result.status });
};
