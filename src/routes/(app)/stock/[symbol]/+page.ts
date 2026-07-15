import type { OHLCVCandle } from '$lib/queries/history';

export const ssr = false;

interface LoadData {
	initialHistory?: OHLCVCandle[];
	initialSymbolNews?: unknown;
	initialFilings?: unknown;
}

export async function load({ params, fetch }): Promise<LoadData> {
	const symbol = params.symbol;
	if (!symbol) return {};

	try {
		const res = await Promise.race([
			fetch(`/api/yf/history?symbol=${encodeURIComponent(symbol)}&range=1y&interval=1d`),
			new Promise<never>((_, reject) =>
				setTimeout(() => reject(new Error('timeout')), 2000)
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
