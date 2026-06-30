import { queryOptions } from '@tanstack/svelte-query';
import type { Asset, ClosedTrade } from '$lib/db/types';

export interface TradesBySymbolResponse {
	positions: Asset[];
	closedTrades: ClosedTrade[];
}

async function fetchTradesBySymbol(symbol: string): Promise<TradesBySymbolResponse> {
	const res = await fetch(`/api/trades?symbol=${encodeURIComponent(symbol)}`);
	if (!res.ok) return { positions: [], closedTrades: [] };
	const json: unknown = await res.json();
	if (!json || typeof json !== 'object') return { positions: [], closedTrades: [] };
	const { positions, closedTrades } = json as Partial<TradesBySymbolResponse>;
	return {
		positions: Array.isArray(positions) ? positions : [],
		closedTrades: Array.isArray(closedTrades) ? closedTrades : []
	};
}

export function tradesBySymbolQueryOptions(symbol: string) {
	return queryOptions({
		queryKey: ['trades', symbol],
		queryFn: () => fetchTradesBySymbol(symbol),
		staleTime: 60_000,
		retry: 1
	});
}
