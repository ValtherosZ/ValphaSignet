import { queryOptions } from '@tanstack/svelte-query';
import type { Asset, ClosedTrade } from '$lib/db/types';

export interface TradesBySymbolResponse {
	positions: Asset[];
	closedTrades: ClosedTrade[];
}

/**
 * Worker-first (always-warm edge read); falls back to the BFF route when
 * the gateway isn't configured, the caller isn't signed in, or it errors.
 */
async function fetchTradesBySymbol(
	symbol: string,
	token: string | null
): Promise<TradesBySymbolResponse> {
	const empty = { positions: [], closedTrades: [] };
	const parse = (json: unknown): TradesBySymbolResponse => {
		if (!json || typeof json !== 'object') return empty;
		const { positions, closedTrades } = json as Partial<TradesBySymbolResponse>;
		return {
			positions: Array.isArray(positions) ? positions : [],
			closedTrades: Array.isArray(closedTrades) ? closedTrades : []
		};
	};

	const workerUrl = import.meta.env.VITE_WORKER_URL;
	if (workerUrl && token) {
		try {
			const res = await fetch(
				`${workerUrl.replace(/\/+$/, '')}/trades?symbol=${encodeURIComponent(symbol)}`,
				{ headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) }
			);
			if (res.ok) return parse(await res.json());
		} catch {
			/* fall through to BFF */
		}
	}

	// SDK transport: uniform timeout + ApiError; graceful empty on failure
	// preserves this query's existing isPending/error semantics.
	const { bff } = await import('$lib/api-client/index');
	try {
		return parse(await bff<Record<string, unknown>[]>(`/api/trades?symbol=${encodeURIComponent(symbol)}`));
	} catch {
		return empty;
	}
}

/**
 * `getToken` should be `useAuth().getToken` from the consuming component
 * (Svelte-context-bound). Passed as a getter so the queryFn resolves a
 * fresh token at fetch time, not at options-build time.
 */
export function tradesBySymbolQueryOptions(
	symbol: string,
	getToken: () => Promise<string | null> = async () => null
) {
	return queryOptions({
		queryKey: ['trades', symbol],
		queryFn: async () => fetchTradesBySymbol(symbol, await yieldToken(getToken)),
		staleTime: 60_000,
		retry: 1
	});
}

/** Resolve the token getter safely (never rejects — null falls back to BFF). */
async function yieldToken(getToken: () => Promise<string | null>): Promise<string | null> {
	try {
		return await getToken();
	} catch {
		return null;
	}
}
