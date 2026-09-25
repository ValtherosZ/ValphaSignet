/**
 * Provider for Frankfurter (https://frankfurter.dev) — free, keyless FX
 * reference rates sourced from ECB publications. Rates are DAILY (fixing
 * ~16:00 CET, frozen on weekends) — suitable for display conversion, not
 * real-time trading. Base is always USD for this app's needs.
 */
import type { Env } from '../env';

const FX_BASE = 'https://api.frankfurter.dev/v1';

export interface FxRates {
	base: 'USD';
	/** ECB reference fixing date (YYYY-MM-DD). */
	date: string;
	/** Units of currency per 1 USD, e.g. `{ EUR: 0.92, THB: 36.5 }`. */
	rates: Record<string, number>;
}

/** Fetch the latest USD-based reference rates. Returns null on any failure. */
export async function fetchFrankfurterLatest(env?: Env): Promise<FxRates | null> {
	void env; // reserved: no auth/secrets needed today
	try {
		const res = await fetch(`${FX_BASE}/latest?base=USD`, {
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) return null;
		const data: any = await res.json();
		if (!data?.rates || typeof data.rates !== 'object') return null;
		const rates: Record<string, number> = {};
		for (const [code, v] of Object.entries(data.rates as Record<string, unknown>)) {
			if (typeof v === 'number' && Number.isFinite(v) && v > 0) rates[code] = v;
		}
		return { base: 'USD', date: String(data.date ?? ''), rates };
	} catch {
		return null;
	}
}
