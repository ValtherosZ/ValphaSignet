<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { usePortfolio, useQuotes } from '$lib/queries/portfolio.svelte';
	import { queryKeys } from '$lib/queries/keys';
	import { useQueryClient } from '@tanstack/svelte-query';
	import { bff } from '$lib/api-client/index';

	const MOVE_THRESHOLD = 2;
	const auth = useAuth();
	const qc = useQueryClient();

	const watchlistQ = useWatchlist();
	const portfolioQ = usePortfolio();

	const trackedSymbols = $derived.by(() => {
		const set = new Set<string>();
		for (const r of watchlistQ.data ?? []) set.add(r.symbol.toUpperCase());
		for (const p of portfolioQ.data?.positions ?? []) {
			if (p.is_active) set.add(p.symbol.toUpperCase());
		}
		return [...set].sort();
	});

	const quotesQ = useQuotes(() => trackedSymbols);

	const STORAGE_KEY = 'bigmove-alerted';

	function todayKey(): string {
		return new Date().toISOString().slice(0, 10);
	}

	function loadAlerted(): Set<string> {
		if (typeof localStorage === 'undefined') return new Set();
		try {
			const raw = localStorage.getItem(`${STORAGE_KEY}-${todayKey()}`);
			return new Set(raw ? (JSON.parse(raw) as string[]) : []);
		} catch {
			return new Set();
		}
	}

	function saveAlerted(set: Set<string>): void {
		if (typeof localStorage === 'undefined') return;
		try {
			localStorage.setItem(`${STORAGE_KEY}-${todayKey()}`, JSON.stringify([...set]));
		} catch {}
	}

	let alerted = loadAlerted();

	$effect(() => {
		const quotes = quotesQ.data;
		if (!quotes || trackedSymbols.length === 0) return;

		for (const symbol of trackedSymbols) {
			const q = quotes[symbol];
			if (!q || typeof q.changePercent !== 'number') continue;

			// Strict: one alert per symbol per day (per device) — a dip below
			// the threshold and re-cross never re-fires (no hysteresis by
			// design). Server-side, the big_move_dedupe ledger enforces the
			// same rule across devices/producers and survives "clear read".
			if (Math.abs(q.changePercent) >= MOVE_THRESHOLD && !alerted.has(symbol)) {
				alerted.add(symbol);
				saveAlerted(alerted);
				const isGain = q.changePercent >= 0;
				const pctStr = `${isGain ? '+' : ''}${q.changePercent.toFixed(1)}%`;
				const desc = `Big move detected — now trading at $${q.price.toFixed(2)}`;

				// SDK transport; fire-and-forget semantics preserved.
				bff('/api/notifications', {
					method: 'POST',
					body: {
						type: 'big_move',
						symbol,
						title: `${isGain ? 'Surge' : 'Drop'} detected`,
						message: `${pctStr} — ${desc}`,
						severity: isGain ? 'info' : 'critical',
						action_url: `/stock/${symbol}`
					}
				})
					.then(() => {
						qc.invalidateQueries({ queryKey: queryKeys.notifications.all });
					})
					.catch(() => {});

				if (isGain) {
					toast.success(`${symbol} surging ${pctStr}`, {
						description: desc,
						duration: 8000,
						action: { label: 'View', onClick: () => goto(`/stock/${symbol}`) }
					});
				} else {
					toast.error(`${symbol} dropping ${pctStr}`, {
						description: desc,
						duration: 8000,
						action: { label: 'View', onClick: () => goto(`/stock/${symbol}`) }
					});
				}
			}
		}
	});
</script>

<!-- Invisible — uses shared query cache, fires toasts + invalidates bell on big moves -->
