/**
 * FX display-currency support (Frankfurter/ECB via the Worker `/fx/latest`).
 *
 * Rates are USD-based daily reference rates — conversion is display-only.
 * When rates are unavailable (Worker down, currency not in the fixing), the
 * helpers degrade to identity so components never render NaN/blank values.
 */
import { createQuery } from '@tanstack/svelte-query';
import { createAuthQuery } from '$lib/queries/create-auth-query';
import { useAuth } from '$lib/auth/clerk.svelte';
import { bff } from '$lib/api-client/index';

export interface FxRates {
	base: string;
	date: string;
	rates: Record<string, number>;
}

async function fetchFxRates(): Promise<FxRates> {
	const base = (import.meta.env.VITE_WORKER_URL as string | undefined)?.replace(/\/+$/, '');
	const res = await fetch(base ? `${base}/fx/latest` : '/fx/latest', {
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new Error(`fx fetch failed: HTTP ${res.status}`);
	return (await res.json()) as FxRates;
}

/** Latest USD→X rates. Rates change daily → 6h client stale time. */
export function useFxRates() {
	return createQuery(() => ({
		queryKey: ['fx', 'latest'],
		queryFn: fetchFxRates,
		staleTime: 6 * 60 * 60_000,
		retry: 1
	}));
}

/** USD→currency units per 1 USD, or null when unknown/unavailable. */
export function usdRate(rates: FxRates | undefined, currency: string): number | null {
	const code = currency.toUpperCase();
	if (code === 'USD') return 1;
	const r = rates?.rates?.[code];
	return typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : null;
}

/** Convert a USD amount; identity when no rate is available. */
export function convertUsd(amountUsd: number, currency: string, rates: FxRates | undefined): number {
	const rate = usdRate(rates, currency);
	return rate === null ? amountUsd : amountUsd * rate;
}

// --- User preference (wallet_settings.currency via the BFF) -----------------

interface CurrencySetting {
	currency: string;
}

async function fetchCurrencySetting(): Promise<CurrencySetting> {
	return bff<CurrencySetting>('/api/settings/currency');
}

/** The signed-in user's display currency (default USD when unset). */
export function useDisplayCurrency() {
	const auth = useAuth();
	const query = createAuthQuery<CurrencySetting>(() => ({
		queryKey: ['settings', 'currency'],
		queryFn: fetchCurrencySetting,
		staleTime: 5 * 60_000,
		retry: 1
	}));
	return {
		query,
		/** 'USD' until the setting loads or when signed out. */
		currency: (query.data?.currency ?? 'USD').toUpperCase()
	};
}
