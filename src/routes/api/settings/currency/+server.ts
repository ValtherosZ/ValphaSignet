import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';
import { isDisplayCurrency } from '@/lib/fx/currencies';

/**
 * Display-currency preference, persisted on the existing `wallet_settings`
 * row (the `currency` column — previously always "USD"). Read defaults to
 * USD for users with no wallet row yet; a PUT creates the row first.
 */
export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'forbidden' }, { status: 403 });

	const { getWalletSettings } = await import('@/lib/db/assets');
	const settings = await getWalletSettings(userId).catch(() => null);
	const stored = settings?.currency ?? 'USD';
	return Response.json({ currency: isDisplayCurrency(stored) ? stored : 'USD' });
};

const putSchema = z.object({ currency: z.string().min(3).max(3) });

export const PUT: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'forbidden' }, { status: 403 });

	const body = putSchema.parse(await event.request.json());
	const currency = body.currency.toUpperCase();
	if (!isDisplayCurrency(currency)) {
		return Response.json({ error: 'unsupported currency' }, { status: 400 });
	}

	const { getWalletSettings, initWallet } = await import('@/lib/db/assets');
	const { supabaseAdmin } = await import('@/lib/db/supabase-client');

	// Ensure the row exists (initWallet is a no-op when it does), then patch.
	let settings = await getWalletSettings(userId).catch(() => null);
	if (!settings) {
		settings = await initWallet(0, userId).catch(() => null);
	}
	if (settings) {
		// `as any` matches the existing wallet_settings writes (api/assets) —
		// the generated Database Update map lacks this table's columns.
		const { error } = await (supabaseAdmin as any)
			.from('wallet_settings')
			.update({ currency })
			.eq('id', settings.id)
			.eq('user_id', userId);
		if (error) return Response.json({ error: error.message }, { status: 500 });
	}

	return Response.json({ currency });
};
