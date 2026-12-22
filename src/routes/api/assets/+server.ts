import type { RequestHandler } from '@sveltejs/kit';
import { getAuthUserId } from '@/lib/server/auth';
import {
	getActiveAssets,
	getClosedTrades,
	sumClosedPnl,
	getStrategies,
	getWalletSettings,
	initWallet,
	closeAsset,
	updateAssetWithCashRebalance,
	addStrategy,
	updateStrategy,
	deleteStrategy,
	updateCashBalance,
	deleteClosedTrade,
	resetAnalyticsData,
	addOrMergeAsset
} from '@/lib/db/assets';
import { getWorkerQuotes, workerBatchToFlat } from '@/lib/server/worker';
import { parsePositionUpdate } from '@/lib/db/position-update';

const VALID_ACTIONS = new Set([
  'close', 'update', 'createStrategy', 'updateStrategy', 'deleteStrategy',
  'adjustCash', 'setCash', 'deleteTrade', 'recalculateCash', 'logBalance', 'deleteBalanceEntry',
  'deposit', 'withdraw', 'reset',
]);

// A cold gateway cascade (L1 miss → D1 → L3 fetch) takes 0.5–2s; the old
// 800ms cap guaranteed quotes:{} on every cold start, forcing the first
// dashboard load to render average_cost as the price with "—" P&L.
const EMBEDDED_QUOTES_TIMEOUT = 2500;

// Numeric guards for the money paths. The RPCs are parameterised (no SQL
// injection), but they trust their inputs: a negative quantity made `v_cost`
// negative, which passed the buying-power check and CREDITED cash.
function isPositiveNumber(v: unknown): v is number {
	return typeof v === 'number' && Number.isFinite(v) && v > 0;
}
function isNonNegativeNumber(v: unknown): v is number {
	return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}
const SYMBOL_RE = /^[A-Z0-9.-]{1,20}$/i;

export const GET: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	if (event.url.searchParams.get('section') === 'balances') {
		const { getBalanceEntries } = await import('@/lib/db/account-balances');
		const entries = await getBalanceEntries(100, userId);
		return Response.json({ entries });
	}

	// Read failures are FLAGGED, not swallowed into a confident-looking zero:
	// a wallet read error used to return 200 with cash=$0.00 (cached as
	// success for the client's staleTime), collapsing "Cash + open P&L" with
	// no error anywhere. The `degraded` flag lets the UI show a retry banner
	// instead of lying with $0. Positions failures matter even more — a DB
	// outage rendered "No positions yet" as if the user had none.
	let walletFailed = false;
	let positionsFailed = false;
	// A failed history read is flagged too: "no closed trades / no strategies"
	// on a DB blip looked like the user's records had vanished.
	let historyFailed = false;
	const [wallet, positions, closedTrades, strategies] = await Promise.all([
		getWalletSettings(userId)
			.then((w) => w ?? initWallet(0, userId))
			.catch(() => {
				walletFailed = true;
				return null;
			}),
		getActiveAssets(userId).catch(() => {
			positionsFailed = true;
			return [];
		}),
		getClosedTrades(50, userId).catch(() => {
			historyFailed = true;
			return [];
		}),
		getStrategies(userId).catch(() => {
			historyFailed = true;
			return [];
		})
	]);

	let quotes: Record<string, unknown> = {};
	const symbols = (positions as { symbol: string }[]).map((p) => p.symbol);
	if (symbols.length > 0) {
		try {
			const batch = await Promise.race([
				getWorkerQuotes(symbols),
				new Promise<null>((resolve) => setTimeout(() => resolve(null), EMBEDDED_QUOTES_TIMEOUT))
			]);
			if (batch) quotes = workerBatchToFlat(batch);
		} catch {
			/* best-effort — portfolio still returns without quotes */
		}
	}

	return Response.json({
		positions,
		closedTrades,
		strategies,
		cash: wallet?.cash_balance ?? 0,
		quotes,
		...(walletFailed || positionsFailed || historyFailed ? { degraded: true } : {})
	});
};

export const POST: RequestHandler = async (event) => {
	const userId = getAuthUserId(event);
	if (!userId) return Response.json({ error: 'unauthorized' }, { status: 401 });
	// Malformed JSON is the client's mistake, not a server fault (it used to
	// surface as a 500 from an unhandled parse error).
	const body = await event.request.json().catch(() => null);
	if (!body || typeof body !== 'object') {
		return Response.json({ error: 'Invalid request body' }, { status: 400 });
	}

	if (body.action && !VALID_ACTIONS.has(body.action)) {
		return Response.json({ error: 'Invalid action' }, { status: 400 });
	}

	if (body.action === 'close') {
		if (typeof body.id !== 'string' || !body.id || !isPositiveNumber(body.exitPrice)) {
			return Response.json({ error: 'A position and a positive exit price are required.' }, { status: 400 });
		}
		try {
			const trade = await closeAsset(body.id, body.exitPrice, userId);
			return Response.json(trade);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to close position' }, { status: 500 });
		}
	}

	if (body.action === 'update') {
		// Validate BEFORE anything touches money. Only the editable columns get
		// through, each with its own rule — a negative quantity used to pass
		// the cost-basis rebalance and credit cash, and any other column
		// (user_id, symbol, is_active) could be rewritten from the client.
		const parsed = parsePositionUpdate(body.id, body.updates);
		if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
		// A strategy must be the caller's own — nothing in the database
		// enforces it (assets.strategy_id has no foreign key).
		const strategyId = parsed.updates.strategy_id;
		if (typeof strategyId === 'string') {
			const owned = await getStrategies(userId)
				.then((rows) => rows.some((s) => s.id === strategyId))
				.catch(() => false);
			if (!owned) return Response.json({ error: 'Unknown strategy.' }, { status: 400 });
		}
		try {
			const updated = await updateAssetWithCashRebalance(parsed.id, parsed.updates, userId);
			return Response.json(updated);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to update position' }, { status: 500 });
		}
	}

	if (body.action === 'createStrategy') {
		try {
			const strategy = await addStrategy({ name: body.name, description: body.description, color: body.color }, userId);
			return Response.json(strategy);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to create strategy' }, { status: 500 });
		}
	}

	if (body.action === 'updateStrategy') {
		try {
			const strategy = await updateStrategy(body.id, body.updates, userId);
			return Response.json(strategy);
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to update strategy' }, { status: 500 });
		}
	}

	if (body.action === 'deleteStrategy') {
		try {
			await deleteStrategy(body.id, userId);
			return Response.json({ success: true });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to delete strategy' }, { status: 500 });
		}
	}

	if (body.action === 'adjustCash') {
		if (typeof body.delta !== 'number' || !Number.isFinite(body.delta) || body.delta === 0) {
			return Response.json({ error: 'A non-zero amount is required.' }, { status: 400 });
		}
		try {
			await updateCashBalance(body.delta, userId);
			return Response.json({ success: true });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to adjust cash' }, { status: 500 });
		}
	}

	if (body.action === 'setCash') {
		if (!isNonNegativeNumber(body.amount)) {
			return Response.json({ error: 'A cash balance of zero or more is required.' }, { status: 400 });
		}
		try {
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
			await deleteClosedTrade(body.id, userId);
			return Response.json({ success: true });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to delete trade' }, { status: 500 });
		}
	}

	if (body.action === 'recalculateCash') {
		try {
			let wallet = await getWalletSettings(userId);
			if (!wallet) {
				wallet = await initWallet(0, userId);
			}
			const activeAssets = await getActiveAssets(userId);
			// Every closed trade, not just the latest 50: summing a truncated
			// page made this "repair" tool overwrite cash with a wrong figure.
			const realizedPnl = await sumClosedPnl(userId);
			const { getBalanceEntries } = await import('@/lib/db/account-balances');
			const entries = await getBalanceEntries(1000, userId);
			const totalInvested = activeAssets.reduce((sum, a) => sum + a.average_cost * a.quantity, 0);
			// Net contributions (deposits − withdrawals). Other entry types
			// (trade_pnl/manual/adjustment) are excluded — their effect is already
			// captured by realizedPnl or the wallet update, so counting them would
			// double-count. Mirrors buildEquitySeries in equity-series.ts.
			const netDeposits = entries
				.filter((e) => e.type === 'deposit' || e.type === 'withdrawal')
				.reduce((sum, e) => sum + (e.type === 'deposit' ? (e.amount ?? 0) : -(e.amount ?? 0)), 0);
			const correctCash = Math.max(0, netDeposits - totalInvested + realizedPnl);
			const { supabaseAdmin } = await import('@/lib/db/supabase-client');
			const { error: updateError } = await (supabaseAdmin as any)
				.from('wallet_settings')
				.update({ cash_balance: correctCash })
				.eq('id', wallet!.id)
				.eq('user_id', userId);
			if (updateError) throw updateError;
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

			// Idempotency (money guard): a replayed deposit/withdraw must not
			// credit/debit twice or write duplicate ledger rows. Duplicate →
			// report the first execution's success.
			{
				const { claimIdempotencyKey } = await import('@/lib/db/idempotency');
				if (!(await claimIdempotencyKey(event.request.headers.get('idempotency-key'), userId))) {
					return Response.json({ success: true, duplicate: true });
				}
			}

			// Atomic cash adjustment (migration 026 adjust_cash): the
			// sufficiency check and the update are one statement — two
			// concurrent withdrawals can no longer both pass a stale read and
			// drive cash negative. Falls back to the legacy read-then-update
			// path when the RPC isn't applied yet.
			const delta = isWithdraw ? -amount : amount;
			let newBalance: number | null = null;
			try {
				const { supabaseAdmin } = await import('@/lib/db/supabase-client');
				const { data, error: rpcError } = await (supabaseAdmin as any)
					.rpc('adjust_cash', { p_user_id: userId, p_delta: delta, p_floor: 0 })
					.single();
				if (rpcError) throw rpcError;
				newBalance = Number(data);
			} catch (rpcErr: any) {
				if (String(rpcErr?.message).includes('INSUFFICIENT_CASH')) {
					let cashNow = 0;
					const wallet = await getWalletSettings(userId).catch(() => null);
					if (wallet) cashNow = wallet.cash_balance;
					else await initWallet(0, userId).catch(() => null);
					return Response.json(
						{
							error: `Insufficient cash. Requested ${amount.toFixed(2)} but only ${cashNow.toFixed(2)} available.`,
						},
						{ status: 402 }
					);
				}
				// RPC unavailable (026 not applied) or transient — legacy path.
				console.warn('[deposit/withdraw] adjust_cash unavailable, legacy path:', rpcErr?.message);

				let wallet = await getWalletSettings(userId);
				if (!wallet) wallet = await initWallet(0, userId);
				if (!wallet) return Response.json({ error: 'No wallet' }, { status: 500 });

				if (isWithdraw && amount > wallet.cash_balance) {
					return Response.json(
						{
							error: `Insufficient cash. Requested ${amount.toFixed(2)} but only ${wallet.cash_balance.toFixed(2)} available.`,
						},
						{ status: 402 }
					);
				}

				await updateCashBalance(delta, userId);
				const after = await getWalletSettings(userId);
				newBalance = after?.cash_balance ?? 0;
			}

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
			const deleted = await resetAnalyticsData(userId);
			return Response.json({ success: true, deleted });
		} catch (err: any) {
			return Response.json({ error: err.message || 'Failed to reset data' }, { status: 500 });
		}
	}

	// Default action: open (buy) a position. Validate BEFORE anything touches
	// money. The RPC trusts its inputs, and a negative quantity used to pass
	// the buying-power check and credit cash.
	if (
		typeof body.symbol !== 'string' ||
		!SYMBOL_RE.test(body.symbol.trim()) ||
		!isPositiveNumber(body.quantity) ||
		!isNonNegativeNumber(body.average_cost)
	) {
		return Response.json(
			{ error: 'A symbol, a quantity above zero and a cost of zero or more are required.' },
			{ status: 400 }
		);
	}
	body.symbol = body.symbol.trim().toUpperCase();

	// Tier-aware position limit — matrix + message from the shared single
	// source (packages/shared/src/tiers.ts; null = unlimited).
	{
		// Idempotency FIRST (money guard): a replayed BUY (double-click that
		// beat the disabled flag, Enter auto-repeat, timeout+retry after a
		// SUCCEEDED server call, two tabs) must be a no-op — the merge RPC is
		// deliberately non-idempotent, so a second execution silently doubles
		// the position AND the cash debit. Duplicate → report success (the
		// first execution's outcome is the truth).
		const { claimIdempotencyKey } = await import('@/lib/db/idempotency');
		if (!(await claimIdempotencyKey(event.request.headers.get('idempotency-key'), userId))) {
			return Response.json({ ok: true, duplicate: true });
		}

		const { getSubscriptionStatus } = await import('@/lib/db/user-profiles');
		const { tierLimits, limitReachedMessage } = await import('$shared/tiers');
		const status = await getSubscriptionStatus(userId);
		const posLimit = tierLimits(status).positions;
		if (posLimit !== null) {
			const existing = await getActiveAssets(userId).catch(() => []);
			// Merging an existing position doesn't add a new slot — only block NEW symbols.
			const isNew = !(existing as any[]).some((p) => p.symbol === body.symbol?.toUpperCase());
			if (isNew && existing.length >= posLimit) {
				return Response.json(
					{ error: limitReachedMessage('positions', posLimit) },
					{ status: 403 },
				);
			}
		}
	}

	try {
		// Try the atomic RPC (open_or_merge_position). Falls back to the
		// multi-step path if the function doesn't exist (migration 012 not applied).
		try {
			const { supabaseAdmin } = await import('@/lib/db/supabase-client');
			const { error: rpcError } = await (supabaseAdmin as any)
				.rpc('open_or_merge_position', {
					p_symbol: body.symbol.toUpperCase(),
					p_quantity: body.quantity,
					p_average_cost: body.average_cost,
					p_name: body.name ?? null,
					p_user_id: userId
				})
				.single();
			if (!rpcError) return Response.json({ ok: true });
		} catch {
			// RPC unavailable — fall through to the multi-step fallback.
		}

		// --- Multi-step fallback (non-atomic; replaced by RPC when available) ---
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
