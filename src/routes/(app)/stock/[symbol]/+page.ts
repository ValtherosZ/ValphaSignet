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

	const [historyRes] = await Promise.allSettled([
		fetch(`/api/yf/history?symbol=${encodeURIComponent(symbol)}&range=1y&interval=1d`),
	]);

	const data: LoadData = {};

	if (historyRes.status === 'fulfilled' && historyRes.value.ok) {
		try {
			const json = await historyRes.value.json();
			if (Array.isArray(json) && json.length > 0) {
				data.initialHistory = json;
			}
		} catch {}
	}

	return data;
}
