/**
 * Per-symbol positions + closed trades (stock-page chart markers).
 * @see src/routes/api/trades/+server.ts
 */
import { bff } from './index';
import type { ClosedTrade } from '$lib/db/types';

export interface SymbolTrades {
	positions: Record<string, unknown>[];
	closedTrades: ClosedTrade[];
}

export function tradesForSymbol(symbol: string): Promise<SymbolTrades> {
	return bff<SymbolTrades>(`/api/trades?symbol=${encodeURIComponent(symbol)}`);
}
