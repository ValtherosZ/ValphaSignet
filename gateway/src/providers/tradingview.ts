/**
 * TradingView scanner provider — fetches top stocks by market cap and
 * aggregates them into sector-level performance metrics.
 *
 * Ported from the BFF screener route (`src/routes/api/screener/+server.ts`).
 * The gateway uses D1 for caching instead of an in-memory Map, so this module
 * is stateless — just the fetch + aggregation logic.
 */
import type { SectorAggregate } from '../env';

const COLUMNS = [
	'name', 'description', 'close', 'volume', 'market_cap_basic',
	'price_earnings_ttm', 'price_book_fq', 'dividends_yield_current',
	'RSI', 'change', 'sector', 'industry', 'Perf.W',
	'price_52_week_high', 'price_52_week_low',
];

interface ScreenerRow {
	symbol: string;
	name: string;
	changePercent: number;
	marketCap: number | null;
	pe: number | null;
	sector: string | null;
}

interface TvRow {
	s: string;
	d: (string | number | null)[];
}

async function tvScan(body: Record<string, unknown>): Promise<TvRow[]> {
	try {
		const res = await fetch('https://scanner.tradingview.com/america/scan', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Origin: 'https://www.tradingview.com',
				Referer: 'https://www.tradingview.com/',
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(8_000),
		});
		if (!res.ok) return [];
		const json: unknown = await res.json();
		if ((json as { error?: string }).error) return [];
		return ((json as { data?: TvRow[] }).data) ?? [];
	} catch {
		return [];
	}
}

function parseRow(row: TvRow): ScreenerRow {
	const d = row.d;
	const close = (d[2] as number) ?? 0;
	const change = (d[9] as number) ?? 0;
	const prevClose = close - change;
	return {
		symbol: row.s?.split(':')[1] || row.s,
		name: (d[1] as string) || (d[0] as string) || row.s,
		changePercent: prevClose !== 0 ? (change / prevClose) * 100 : 0,
		marketCap: (d[4] as number | null) ?? null,
		pe: (d[5] as number | null) ?? null,
		sector: (d[10] as string | null) ?? null,
	};
}

export async function fetchSectors(): Promise<SectorAggregate[]> {
	const body = {
		markets: ['america'],
		symbols: { query: { types: [] }, tickers: [] },
		options: { lang: 'en' },
		columns: COLUMNS,
		sort: { sortBy: 'market_cap_basic', sortOrder: 'desc' },
		range: [0, 150],
		ignore_unknown_fields: false,
		filter: [
			{ left: 'is_primary', operation: 'equal', right: true },
			{ left: 'market_cap_basic', operation: 'nempty' },
			{ left: 'sector', operation: 'nempty' },
		],
	};

	const rows = (await tvScan(body)).map(parseRow);

	const sectorMap = new Map<string, {
		changes: number[];
		pes: number[];
		totalCap: number;
		count: number;
		stocks: { symbol: string; name: string; changePercent: number }[];
	}>();

	for (const s of rows) {
		if (!s.sector) continue;
		const sec = sectorMap.get(s.sector) || { changes: [], pes: [], totalCap: 0, count: 0, stocks: [] };
		sec.changes.push(s.changePercent);
		if (s.pe != null && s.pe > 0) sec.pes.push(s.pe);
		sec.totalCap += s.marketCap || 0;
		sec.count++;
		if (sec.stocks.length < 3) sec.stocks.push({ symbol: s.symbol, name: s.name, changePercent: s.changePercent });
		sectorMap.set(s.sector, sec);
	}

	return Array.from(sectorMap.entries()).map(([sector, d]) => ({
		sector,
		avgChangePercent: d.changes.reduce((a, b) => a + b, 0) / d.changes.length,
		avgPe: d.pes.length > 0 ? d.pes.reduce((a, b) => a + b, 0) / d.pes.length : null,
		totalMarketCap: d.totalCap,
		stockCount: d.count,
		topStocks: d.stocks,
	})).sort((a, b) => b.totalMarketCap - a.totalMarketCap);
}
