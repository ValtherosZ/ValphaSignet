/**
 * Journal math: the reference for the fill model (docs/journal-design.md).
 *
 * Postgres is the source of truth. The `apply_fill` RPC family
 * (supabase/migrations/034_trade_fills.sql) does this arithmetic with exact
 * NUMERICs. This module is the same algorithm in TypeScript. The UI uses it
 * for previews and optimistic updates, and the SQL tests use it as an oracle,
 * so the two must agree.
 *
 * Rules: fills replay in time order (traded_at, then the order they were
 * recorded); buys add at a running weighted average cost; a sell reduces
 * quantity, keeps the average, and becomes one closed trade realised against
 * that average; a sell above the quantity held at that point is an error.
 * Long only.
 */

export type FillSide = 'buy' | 'sell';

/**
 * One executed order. `seq` is a stored fill's insertion order and breaks
 * ties in time. A fill without one has not been stored yet (a preview, an
 * optimistic row): it replays after the stored fills at the same time, in
 * the order it was given.
 */
export interface JournalFill {
	symbol: string;
	side: FillSide;
	quantity: number;
	price: number;
	tradedAt: string;
	id?: string;
	seq?: number;
}

export interface DerivedPosition {
	symbol: string;
	quantity: number;
	averageCost: number;
	openedAt: string;
}

export interface DerivedClosedTrade {
	symbol: string;
	fillId?: string;
	quantity: number;
	entryPrice: number;
	exitPrice: number;
	pnl: number;
	pnlPercent: number;
	openedAt: string;
	closedAt: string;
}

export type ReplayError = {
	ok: false;
	code: 'SELL_EXCEEDS_HOLDINGS';
	message: string;
	/** The fill that was rejected. */
	fill: JournalFill;
	/** Quantity held when it would have been applied. */
	held: number;
};

export type ReplayOk = {
	ok: true;
	/** Null once the symbol is fully closed. */
	position: DerivedPosition | null;
	closedTrades: DerivedClosedTrade[];
};

export type JournalReplay = ReplayOk | ReplayError;

function time(value: string | undefined): number {
	const ms = value ? Date.parse(value) : Number.NaN;
	return Number.isNaN(ms) ? 0 : ms;
}

/**
 * Sort order shared with the SQL: traded_at, then insertion order.
 *
 * The tie used to fall through to `id`, a random UUID — the same two fills
 * could replay in either order here, and neither order matched what the
 * database would choose. It now only depends on `seq` and on the order the
 * fills were given, which is the order a batch is inserted in.
 */
function compareFills(a: IndexedFill, b: IndexedFill): number {
	const byTime = time(a.fill.tradedAt) - time(b.fill.tradedAt);
	if (byTime !== 0) return byTime;
	const seqA = a.fill.seq;
	const seqB = b.fill.seq;
	if (seqA !== undefined && seqB !== undefined) return seqA - seqB;
	// A fill that is not stored yet comes after the stored ones at its time.
	if (seqA !== undefined) return -1;
	if (seqB !== undefined) return 1;
	return a.index - b.index;
}

type IndexedFill = { fill: JournalFill; index: number };

/** Replay one symbol's fills (pass any superset; other symbols are ignored). */
export function replaySymbol(symbol: string, fills: JournalFill[]): JournalReplay {
	const ordered = fills
		.filter((f) => f.symbol === symbol)
		.map((fill, index) => ({ fill, index }))
		.sort(compareFills)
		.map((entry) => entry.fill);
	const closedTrades: DerivedClosedTrade[] = [];
	let quantity = 0;
	let cost = 0;
	let average = 0;
	let openedAt = '';

	for (const fill of ordered) {
		if (fill.side === 'buy') {
			if (quantity === 0) {
				openedAt = fill.tradedAt;
				cost = 0;
			}
			cost += fill.quantity * fill.price;
			quantity += fill.quantity;
			average = cost / quantity;
			continue;
		}

		if (fill.quantity > quantity) {
			return {
				ok: false,
				code: 'SELL_EXCEEDS_HOLDINGS',
				message: `Selling ${fill.quantity} ${symbol} at ${fill.tradedAt} but only ${quantity} held at that point. Add the opening buy first, or check the dates.`,
				fill,
				held: quantity
			};
		}
		closedTrades.push({
			symbol,
			fillId: fill.id,
			quantity: fill.quantity,
			entryPrice: average,
			exitPrice: fill.price,
			pnl: (fill.price - average) * fill.quantity,
			pnlPercent: average > 0 ? ((fill.price - average) / average) * 100 : 0,
			openedAt,
			closedAt: fill.tradedAt
		});
		quantity -= fill.quantity;
		cost = average * quantity;
	}

	return {
		ok: true,
		position:
			quantity > 0 ? { symbol, quantity, averageCost: average, openedAt } : null,
		closedTrades
	};
}

/** Replay every symbol. Stops at the first symbol whose history cannot be replayed. */
export function replayAll(
	fills: JournalFill[]
): { positions: DerivedPosition[]; closedTrades: DerivedClosedTrade[]; error: ReplayError | null } {
	const symbols = [...new Set(fills.map((f) => f.symbol))].sort();
	const positions: DerivedPosition[] = [];
	const closedTrades: DerivedClosedTrade[] = [];
	for (const symbol of symbols) {
		const result = replaySymbol(symbol, fills);
		if (!result.ok) return { positions: [], closedTrades: [], error: result };
		if (result.position) positions.push(result.position);
		closedTrades.push(...result.closedTrades);
	}
	closedTrades.sort((a, b) => time(a.closedAt) - time(b.closedAt));
	return { positions, closedTrades, error: null };
}

/** Sells minus buys, in currency units. */
export function cashFromFills(fills: JournalFill[]): number {
	return fills.reduce(
		(sum, f) => sum + (f.side === 'sell' ? f.quantity * f.price : -f.quantity * f.price),
		0
	);
}

/** Ledger entry as far as cash is concerned. `trade_pnl` and `manual` are snapshots, not flows. */
export type LedgerFlow = { type: string; amount: number | null };

/**
 * Cash = deposits − withdrawals + adjustments + sells − buys. Mirrors
 * `journal_derived_cash` in the migration.
 */
export function deriveCash(ledger: LedgerFlow[], fills: JournalFill[]): number {
	const fromLedger = ledger.reduce((sum, e) => {
		if (e.amount == null) return sum;
		if (e.type === 'deposit' || e.type === 'adjustment') return sum + e.amount;
		if (e.type === 'withdrawal') return sum - e.amount;
		return sum;
	}, 0);
	return fromLedger + cashFromFills(fills);
}
