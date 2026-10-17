import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

/**
 * Push dispatch — called by the gateway alert-check (INTERNAL_API_SECRET
 * bearer, mirroring the BFF-cron pattern). The Worker can't run `web-push`
 * (Node crypto), so it batches triggered in-app alerts here and the BFF
 * fans out to each user's registered devices.
 */
const dispatchSchema = z.object({
	items: z
		.array(
			z.object({
				user_id: z.string().min(1),
				title: z.string().min(1).max(200),
				body: z.string().max(500),
				url: z.string().max(300).optional(),
				tag: z.string().max(100).optional()
			})
		)
		.min(1)
		.max(50)
});

export const POST: RequestHandler = async ({ request }) => {
	const { env } = await import('$env/dynamic/private');
	const secret = env.INTERNAL_API_SECRET;
	if (!secret) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const auth = request.headers.get('authorization') || '';
	if (auth !== `Bearer ${secret}`) return Response.json({ error: 'unauthorized' }, { status: 401 });

	const parsed = dispatchSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: 'invalid_payload' }, { status: 400 });

	const { isPushConfigured, pushToUser } = await import('@/lib/server/push');
	if (!isPushConfigured()) {
		return Response.json({ ok: false, skipped: true, reason: 'push not configured' });
	}

	// One user may trigger several rules in a tick — collapse to their last
	// item so a burst shows one notification (tag-based collapse upstream).
	const byUser = new Map<string, (typeof parsed.data.items)[number]>();
	for (const item of parsed.data.items) byUser.set(item.user_id, item);

	let pushed = 0;
	let errors = 0;
	for (const [userId, item] of byUser) {
		try {
			const n = await pushToUser(userId, {
				title: item.title,
				body: item.body,
				url: item.url,
				tag: item.tag
			});
			if (n > 0) pushed++;
		} catch (e) {
			errors++;
			console.error('[push] dispatch failed for user', e instanceof Error ? e.message : e);
		}
	}

	return Response.json({ ok: true, pushed, errors });
};
