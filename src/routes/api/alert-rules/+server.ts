import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

const createRuleSchema = z.object({
	symbol: z.string().min(1).max(20),
	metric: z.enum(['price', 'rsi', 'pe_ratio', 'market_cap', 'dividend_yield', 'change_percent', 'volume']),
	operator: z.enum(['gt', 'lt', 'gte', 'lte', 'eq', 'crosses_above', 'crosses_below']),
	threshold: z.number(),
	channels: z.array(z.enum(['in_app', 'email'])).default(['in_app']),
	cooldown_minutes: z.number().int().min(0).default(60),
});

const updateRuleSchema = z.object({
	id: z.string().min(1),
	updates: z.record(z.string(), z.unknown()),
});

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const { getAllAlertRules } = await import('@/lib/db/alert-rules');
	const rules = await getAllAlertRules(userId);
	return Response.json(rules);
};

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const raw = await event.request.json();
	const body = createRuleSchema.parse(raw);
	const { createAlertRule } = await import('@/lib/db/alert-rules');
	const rule = await createAlertRule(body as any, userId);
	return Response.json(rule);
};

export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const raw = await event.request.json();
	const body = updateRuleSchema.parse(raw);
	const { updateAlertRule } = await import('@/lib/db/alert-rules');
	const rule = await updateAlertRule(body.id, body.updates, userId);
	return Response.json(rule);
};

export const DELETE: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	const id = event.url.searchParams.get('id');
	if (!id) return Response.json({ error: 'id required' }, { status: 400 });
	const { deleteAlertRule } = await import('@/lib/db/alert-rules');
	await deleteAlertRule(id, userId);
	return Response.json({ ok: true });
};
