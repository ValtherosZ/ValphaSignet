import type { ClosedTrade } from '$lib/db/types';

/** Per-symbol rollup of realized performance from closed trades. */
export interface SymbolStat {
	symbol: string;
	/** Net realized P&L across all closed trades for this symbol. */
	pnl: number;
	tradeCount: number;
	wins: number;
	losses: number;
	/** Fraction of closed trades at a gain, in [0, 1]. */
	winRate: number;
}

/**
 * Group closed trades by symbol and compute per-symbol realized P&L, trade
 * count, and win rate. Pure client-side compute over the trades already loaded
 * by `useAnalytics()` — no new fetch. Output is sorted by absolute P&L
 * contribution descending so the biggest movers anchor the radar.
 *
 * Negative `pnl` symbols are kept (they show on the radar as inward-pointing
 * vertices); pass `winnersOnly` to filter them out if a chart only wants
 * contributors.
 */
export function groupBySymbol(
	trades: ClosedTrade[],
	opts: { winnersOnly?: boolean; limit?: number } = {}
): SymbolStat[] {
	const { winnersOnly = false, limit } = opts;
	const map = new Map<string, SymbolStat>();

	for (const t of trades) {
		const sym = t.symbol ?? '?';
		const pnl = t.pnl ?? 0;
		const cur =
			map.get(sym) ?? { symbol: sym, pnl: 0, tradeCount: 0, wins: 0, losses: 0, winRate: 0 };
		cur.pnl += pnl;
		cur.tradeCount += 1;
		if (pnl > 0) cur.wins += 1;
		else if (pnl < 0) cur.losses += 1;
		map.set(sym, cur);
	}

	let out = [...map.values()];
	if (winnersOnly) out = out.filter((s) => s.pnl > 0);
	for (const s of out) {
		s.winRate = s.tradeCount > 0 ? s.wins / s.tradeCount : 0;
	}
	out.sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl));
	if (limit && limit > 0) out = out.slice(0, limit);
	return out;
}

/** The single best- and worst-performing symbol, or null when fewer than 1. */
export function bestAndWorst(
	stats: SymbolStat[]
): { best: SymbolStat | null; worst: SymbolStat | null } {
	if (stats.length === 0) return { best: null, worst: null };
	let best = stats[0];
	let worst = stats[0];
	for (const s of stats) {
		if (s.pnl > best.pnl) best = s;
		if (s.pnl < worst.pnl) worst = s;
	}
	return { best, worst };
}

/**
 * Normalize a per-symbol P&L value to a 0–1 radar radius using a diverging
 * scale: 0.5 = breakeven, 1.0 = max profit, 0.0 = max loss. `maxAbs` is the
 * largest |pnl| across symbols (the scale's anchor). Symbols at exactly 0 sit
 * on the 0.5 ring.
 */
export function divergingRadius(pnl: number, maxAbs: number): number {
	if (maxAbs <= 0) return 0.5;
	const clamped = Math.max(-maxAbs, Math.min(maxAbs, pnl));
	return 0.5 + 0.5 * (clamped / maxAbs);
}
