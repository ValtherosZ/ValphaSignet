import type { RequestHandler } from '@sveltejs/kit';
import { z } from 'zod';

const VALID_ACTIONS = new Set([
  'close', 'update', 'createStrategy', 'updateStrategy', 'deleteStrategy',
  'adjustCash', 'setCash', 'deleteTrade', 'recalculateCash', 'logBalance', 'deleteBalanceEntry',
  'deposit', 'withdraw', 'reset',
]);

export const GET: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	if (event.url.searchParams.get('section') === 'balances') {
		const { getBalanceEntries } = await import('@/lib/db/account-balances');
		const entries = await getBalanceEntries(100, userId);
		return Response.json({ entries });
	}
	const { getActiveAssets, getClosedTrades, getStrategies, getWalletSettings, initWallet } = await import('@/lib/db/assets');

	const [wallet, positions, closedTrades, strategies] = await Promise.all([
		getWalletSettings(userId).then((w) => w ?? initWallet(0, userId)).catch(() => null),
		getActiveAssets(userId).catch(() => []),
		getClosedTrades(50, userId).catch(() => []),
		getStrategies(userId).catch(() => [])
	]);

	let quotes: Record<string, unknown> = {};
	const symbols = (positions as { symbol: string }[]).map((p) => p.symbol);
	if (symbols.length > 0) {
		try {
			const workerUrl = import.meta.env.VITE_WORKER_URL as string | undefined;
			const secret = process.env.INTERNAL_API_SECRET as string | undefined;
			if (workerUrl && secret) {
				const res = await fetch(
					`${workerUrl}/quotes/batch?symbols=${encodeURIComponent(symbols.join(','))}`,
					{ headers: { Authorization: `Bearer ${secret}` } }
				);
				if (res.ok) {
					const { engineBatchToQuotes } = await import('$lib/engine-fetch');
					quotes = engineBatchToQuotes((await res.json()) as any);
				}
			}
		} catch {
			/* best-effort — portfolio still returns without quotes */
		}
	}

	return Response.json({
		positions,
		closedTrades,
		strategies,
		cash: wallet?.cash_balance ?? 0,
		quotes
	});
};

export const POST: RequestHandler = async (event) => {
	const { getAuthUserId } = await import('@/lib/server/auth');
	const userId = await getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	const body = await event.request.json();

	if (body.action && !VALID_ACTIONS.has(body.action)) {
		return Response.json({ error: 'Invalid action' }, { status: 400 });
	}

	if (body.action === 'close') {
		try {
			const { closeAsset } = await import('@/lib/db/assets');
			const trade = await closeAsset(body.id, body.exitPrice, userId);
			return Response.json(trade);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to close position' }, { status: 500 });
		}
	}

	if (body.action === 'update') {
		try {
			const { updateAssetWithCashRebalance } = await import('@/lib/db/assets');
			const updated = await updateAssetWithCashRebalance(body.id, body.updates, userId);
			return Response.json(updated);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to update position' }, { status: 500 });
		}
	}

	if (body.action === 'createStrategy') {
		try {
			const { addStrategy } = await import('@/lib/db/assets');
			const strategy = await addStrategy({ name: body.name, description: body.description, color: body.color }, userId);
			return Response.json(strategy);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to create strategy' }, { status: 500 });
		}
	}

	if (body.action === 'updateStrategy') {
		try {
			const { updateStrategy } = await import('@/lib/db/assets');
			const strategy = await updateStrategy(body.id, body.updates, userId);
			return Response.json(strategy);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to update strategy' }, { status: 500 });
		}
	}

	if (body.action === 'deleteStrategy') {
		try {
			const { deleteStrategy } = await import('@/lib/db/assets');
			await deleteStrategy(body.id, userId);
			return Response.json({ success: true });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to delete strategy' }, { status: 500 });
		}
	}

	if (body.action === 'adjustCash') {
		try {
			const { updateCashBalance } = await import('@/lib/db/assets');
			await updateCashBalance(body.delta, userId);
			return Response.json({ success: true });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to adjust cash' }, { status: 500 });
		}
	}

	if (body.action === 'setCash') {
		try {
			const { getWalletSettings, initWallet } = await import('@/lib/db/assets');
			let wallet = await getWalletSettings(userId);
			if (!wallet) wallet = await initWallet(0, userId);
			if (!wallet) return Response.json({ error: 'No wallet' }, { status: 500 });
			const { supabaseAdmin } = await import('@/lib/db/supabase-client');
			const { error } = await (supabaseAdmin as any).from('wallet_settings').update({ cash_balance: body.amount }).eq('id', wallet.id).eq('user_id', userId);
			if (error) throw error;
			return Response.json({ success: true, cash: body.amount });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to set cash' }, { status: 500 });
		}
	}

	if (body.action === 'deleteTrade') {
		try {
			const { deleteClosedTrade } = await import('@/lib/db/assets');
			await deleteClosedTrade(body.id, userId);
			return Response.json({ success: true });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to delete trade' }, { status: 500 });
		}
	}

	if (body.action === 'recalculateCash') {
		try {
			const { getActiveAssets, getClosedTrades, getWalletSettings } = await import('@/lib/db/assets');
			let wallet = await getWalletSettings(userId);
			if (!wallet) {
				const { initWallet } = await import('@/lib/db/assets');
				wallet = await initWallet(0, userId);
			}
			const activeAssets = await getActiveAssets(userId);
			const closed = await getClosedTrades(50, userId);
			const totalInvested = activeAssets.reduce((sum, a) => sum + a.average_cost * a.quantity, 0);
			const realizedPnl = closed.reduce((sum, t) => sum + t.pnl, 0);
			const correctCash = Math.max(0, -totalInvested + realizedPnl);
			const { supabaseAdmin } = await import('@/lib/db/supabase-client');
			await (supabaseAdmin as any).from('wallet_settings').update({ cash_balance: correctCash }).eq('id', wallet!.id).eq('user_id', userId);
			return Response.json({ previous: wallet!.cash_balance, corrected: correctCash });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to recalculate' }, { status: 500 });
		}
	}

	if (body.action === 'deposit' || body.action === 'withdraw') {
		try {
			const amount = Number(body.amount);
			if (!amount || amount <= 0) {
				return Response.json({ error: 'Amount must be a positive number.' }, { status: 400 });
			}
			const isWithdraw = body.action === 'withdraw';
			const { getWalletSettings, initWallet, updateCashBalance } = await import('@/lib/db/assets');

			let wallet = await getWalletSettings(userId);
			if (!wallet) wallet = await initWallet(0, userId);
			if (!wallet) return Response.json({ error: 'No wallet' }, { status: 500 });

			if (isWithdraw && amount > wallet.cash_balance) {
				return Response.json(
					{
						error: `Insufficient cash. Requested ${amount.toFixed(2)} but only ${wallet.cash_balance.toFixed(2)} available.`,
					},
					{ status: 402 },
				);
			}

			const delta = isWithdraw ? -amount : amount;
			await updateCashBalance(delta, userId);

			// Re-read to capture the post-update balance for the ledger entry.
			wallet = await getWalletSettings(userId);
			const newBalance = wallet?.cash_balance ?? 0;

			// Ledger entry is non-blocking — the wallet update (above) is the
			// critical operation. If the ledger fails we still return success
			// so the user's deposit isn't lost.
			try {
				const { addBalanceEntry } = await import('@/lib/db/account-balances');
				await addBalanceEntry(
					{
						date: new Date().toISOString().slice(0, 10),
						balance: newBalance,
						type: isWithdraw ? 'withdrawal' : 'deposit',
						amount,
						note: body.note || null,
					},
					userId,
				);
			} catch (ledgerErr) {
				console.error('[deposit] ledger entry failed (wallet updated OK):', ledgerErr);
			}
			return Response.json({ success: true, cash: newBalance });
		} catch (err: any) {
			console.error('[deposit/withdraw] error:', err);
			return Response.json({ error: err.message || 'Failed to process transfer' }, { status: 500 });
		}
	}

	if (body.action === 'logBalance') {
		try {
			const { addBalanceEntry } = await import('@/lib/db/account-balances');
			const entry = await addBalanceEntry(body.entry, userId);
			return Response.json(entry);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to log balance' }, { status: 500 });
		}
	}

	if (body.action === 'deleteBalanceEntry') {
		try {
			const { deleteBalanceEntry } = await import('@/lib/db/account-balances');
			await deleteBalanceEntry(body.id, userId);
			return Response.json({ success: true });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to delete entry' }, { status: 500 });
		}
	}

	if (body.action === 'reset') {
		try {
			const { resetAnalyticsData } = await import('@/lib/db/assets');
			const deleted = await resetAnalyticsData(userId);
			return Response.json({ success: true, deleted });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to reset data' }, { status: 500 });
		}
	}

	try {
		const { getWalletSettings, initWallet, addOrMergeAsset, updateCashBalance } = await import('@/lib/db/assets');
		let wallet = await getWalletSettings(userId);
		if (!wallet) wallet = await initWallet(0, userId);
		if (!wallet) return Response.json({ error: 'No wallet' }, { status: 500 });

		const cost = body.average_cost * body.quantity;
		if (cost > wallet.cash_balance) {
			return Response.json(
				{
					error: `Insufficient buying power. Cost ${cost.toFixed(2)} exceeds available cash ${wallet.cash_balance.toFixed(2)}.`,
				},
				{ status: 402 },
			);
		}

		await addOrMergeAsset(body, userId);
		await updateCashBalance(-cost, userId);
		return Response.json({ ok: true });
	} catch (err: any) {
		return Response.json({ error: err.message || 'Failed to open position' }, { status: 500 });
	}
};
