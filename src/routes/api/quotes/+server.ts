import type { RequestHandler } from '@sveltejs/kit';

const STALE_GRACE_MS = 20 * 60 * 1000;
const IS_DEV = typeof process !== 'undefined' && process.env.NODE_ENV === 'development';

interface QuoteResult {
	symbol: string;
	price: number;
	change: number;
	changePercent: number;
	high: number;
	low: number;
	open: number;
	previousClose: number;
}

async function tryYahoo(
	symbols: string[],
): Promise<{ found: Map<string, QuoteResult>; failed: string[]; reason: string }> {
	if (symbols.length === 0) return { found: new Map(), failed: [], reason: 'none' };
	const { getQuoteFromChart } = await import('@/lib/api/yahoo-finance');
	const found = new Map<string, QuoteResult>();
	const failed: string[] = [];
	let hasTimeout = false;

	const results = await Promise.allSettled(symbols.map((s) => getQuoteFromChart(s)));

	for (let i = 0; i < results.length; i++) {
		const r = results[i];
		if (r.status === 'fulfilled' && r.value) {
			found.set(r.value.symbol, r.value);
		} else {
			failed.push(symbols[i]);
			const reason =
				r.status === 'rejected' ? r.reason?.name || r.reason?.message || 'error' : 'no-data';
			if (reason.includes('abort') || reason.includes('timeout') || reason.includes('AbortError'))
				hasTimeout = true;
		}
	}

	return { found, failed, reason: hasTimeout ? 'timeout' : failed.length > 0 ? 'error' : 'none' };
}

export const GET: RequestHandler = async ({ request }) => {
	const { searchParams } = new URL(request.url);
	const symbols = searchParams.get('symbols')?.split(',').filter(Boolean) || [];
	if (symbols.length === 0) return Response.json({});

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const results: Record<string, any> = {};
	const now = Date.now();
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let cachedFresh = new Map<string, any>();
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let upsertFn: ((q: any[]) => Promise<void>) | null = null;

	// Phase 1: Cache lookup (isolated — errors don't abort)
	try {
		const mod = await import('@/lib/db/cached-quotes');
		upsertFn = mod.upsertCachedQuotes;
		const { fresh, stale } = await mod.getCachedQuotes(symbols);
		cachedFresh = fresh;

		for (const [sym, q] of fresh) {
			results[sym] = {
				symbol: sym,
				price: q.price,
				change: q.change,
				changePercent: q.change_percent,
				high: q.high,
				low: q.low,
				open: q.open,
				previousClose: q.previous_close,
			};
		}
		for (const [sym, q] of stale) {
			if (!results[sym]) {
				const age = now - new Date(q.updated_at).getTime();
				if (age < STALE_GRACE_MS) {
					results[sym] = {
						symbol: sym,
						price: q.price,
						change: q.change,
						changePercent: q.change_percent,
						high: q.high,
						low: q.low,
						open: q.open,
						previousClose: q.previous_close,
						_stale: true,
					};
				}
			}
		}
	} catch (e: unknown) {
		console.error('[quotes] cache lookup failed:', e);
	}

	// Phase 2: Early return only if ALL symbols have fresh cache
	const allFresh = symbols.every((s) => cachedFresh.has(s));
	if (allFresh) return Response.json(results);

	const missing = symbols.filter((s) => !cachedFresh.has(s));
	const freshQuotes: QuoteResult[] = [];

	// Phase 2a: Try the Rust engine for missing symbols
	const stillMissing: string[] = [];
	try {
		const { getEngineQuotes } = await import('@/lib/server/engine');
		const engineQuotes = await getEngineQuotes(missing);
		if (engineQuotes) {
			for (const sym of missing) {
				const eq = engineQuotes.get(sym);
				if (eq) {
					const q: QuoteResult = {
						symbol: sym,
						price: eq.price,
						change: eq.change,
						changePercent: eq.change_percent,
						high: eq.high,
						low: eq.low,
						open: eq.open,
						previousClose: eq.previous_close,
					};
					results[sym] = q;
					freshQuotes.push(q);
				} else {
					stillMissing.push(sym);
				}
			}
		} else {
			stillMissing.push(...missing);
		}
	} catch (e: unknown) {
		console.error('[quotes] engine lookup failed:', e);
		stillMissing.push(...missing);
	}

	let yahooResult = { found: new Map<string, QuoteResult>(), failed: [] as string[], reason: 'none' };

	// Phase 2b: Yahoo Finance fallback for anything the engine didn't have
	if (stillMissing.length > 0) {
		try {
			yahooResult = await tryYahoo(stillMissing);
			for (const [sym, q] of yahooResult.found) {
				results[sym] = q;
				freshQuotes.push(q);
			}
		} catch (e: unknown) {
			console.error('[quotes] API fetch error:', e);
		}
	}

	// Phase 3: Cache write
	if (freshQuotes.length > 0 && upsertFn) {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		upsertFn(freshQuotes).catch((e: any) =>
			console.error('[quotes] cache write failed:', e?.message || e),
		);
	}

	// Phase 4: Warnings + log
	const warnings: string[] = [];
	for (const s of symbols) {
		if (!results[s]) warnings.push(s);
	}
	if (warnings.length > 0) (results as Record<string, unknown>)._warnings = warnings;

	const symbolsLog = IS_DEV ? symbols.join(',') : `${symbols.length} symbols`;
	const warningsLog = IS_DEV ? warnings.join(',') : `${warnings.length} items`;
	const staleCount = symbols.filter((s) => results[s]?._stale).length;
	const engineCount = missing.length - stillMissing.length;
	console.log(
		`[quotes] ${symbolsLog} | Cache: ${cachedFresh.size}F/${staleCount}S | Engine: ${engineCount}/${missing.length} | Yahoo: ${yahooResult.found.size}/${stillMissing.length} (${yahooResult.reason}) | Warnings: [${warningsLog}]`,
	);

	return Response.json(results);
};
