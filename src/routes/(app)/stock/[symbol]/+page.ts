import type { OHLCVCandle } from '$lib/queries/history';
import type { SymbolNewsResult } from '$lib/queries/news';
import type { UnifiedNewsItem } from '$lib/api/news';

export const ssr = false;

interface LoadData {
	initialHistory?: OHLCVCandle[];
	initialSymbolNews?: SymbolNewsResult;
	initialFilings?: UnifiedNewsItem[];
}

export async function load({ params, fetch }): Promise<LoadData> {
	const symbol = params.symbol;
	if (!symbol) return {};

	try {
		// Abort the fetch when the 2s race loses — previously the losing
		// request kept running in the background (wasted connection, and its
		// response body was never consumed).
		const controller = new AbortController();
		const res = await Promise.race([
			fetch(`/api/yf/history?symbol=${encodeURIComponent(symbol)}&range=1y&interval=1d`, {
				signal: controller.signal
			}),
			new Promise<never>((_, reject) =>
				setTimeout(() => {
					controller.abort();
					reject(new Error('timeout'));
				}, 2000)
			),
		]);
		if (res.ok) {
			const json = await res.json();
			if (Array.isArray(json) && json.length > 0) {
				return { initialHistory: json };
			}
		}
	} catch {}

	return {};
}
