import type { BalanceEntry, ClosedTrade } from '$lib/db/types';

export interface EquityPoint {
	date: Date;
	/** Cumulative net contributions (deposits − withdrawals). */
	deposits: number;
	/** Cumulative realized gains from closed trades. */
	realizedPnl: number;
}

interface Delta {
	ts: number;
	dDep: number;
	dPnl: number;
}

const DAY_MS = 86_400_000;

function startOfDay(d: Date): number {
	const x = new Date(d);
	x.setHours(0, 0, 0, 0);
	return x.getTime();
}

/**
 * Build a daily forward-filled equity series from cash-flow events and
 * realized-trade events. Events are sparse (only on trade/deposit days), so the
 * series is forward-filled to one point per day so it renders as a smooth area.
 *
 * Only `deposit` / `withdrawal` balance entries count toward the contributions
 * series; other entry types (e.g. `trade_pnl`) are ignored to avoid
 * double-counting realized gains already captured by `ClosedTrade.pnl`.
 */
export function buildEquitySeries(
	entries: Pick<BalanceEntry, 'date' | 'type' | 'amount'>[],
	trades: Pick<ClosedTrade, 'closed_at' | 'pnl'>[]
): EquityPoint[] {
	const deltas: Delta[] = [];

	for (const e of entries) {
		if (e.type !== 'deposit' && e.type !== 'withdrawal') continue;
		const ts = startOfDay(new Date(e.date));
		if (Number.isNaN(ts)) continue;
		const amt = e.amount ?? 0;
		deltas.push({ ts, dDep: e.type === 'deposit' ? amt : -amt, dPnl: 0 });
	}

	for (const t of trades) {
		const ts = startOfDay(new Date(t.closed_at));
		if (Number.isNaN(ts)) continue;
		deltas.push({ ts, dDep: 0, dPnl: t.pnl ?? 0 });
	}

	if (deltas.length === 0) return [];

	deltas.sort((a, b) => a.ts - b.ts);

	// Aggregate same-day deltas.
	const byDay = new Map<number, { dDep: number; dPnl: number }>();
	for (const d of deltas) {
		const cur = byDay.get(d.ts) ?? { dDep: 0, dPnl: 0 };
		cur.dDep += d.dDep;
		cur.dPnl += d.dPnl;
		byDay.set(d.ts, cur);
	}

	const start = deltas[0].ts;
	const end = startOfDay(new Date());
	if (end < start) return [];

	// Forward-fill to daily buckets.
	const out: EquityPoint[] = [];
	let cumDep = 0;
	let cumPnl = 0;
	for (let t = start; t <= end; t += DAY_MS) {
		const d = byDay.get(t);
		if (d) {
			cumDep += d.dDep;
			cumPnl += d.dPnl;
		}
		out.push({ date: new Date(t), deposits: cumDep, realizedPnl: cumPnl });
	}
	return out;
}
