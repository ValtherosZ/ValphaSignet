<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { fetchEngineQuotes } from '$lib/engine-fetch';
	import { quoteRefetchMs } from '$lib/market-hours';

	interface QuoteLike {
		symbol: string;
		price: number;
		changePercent: number;
	}
	type QuotesLike = Record<string, QuoteLike>;

	const MOVE_THRESHOLD = 3; // |changePercent| >= 3%
	const auth = useAuth();

	// --- Fetch watchlist symbols ---
	const watchlistQ = createQuery<string[]>(() => ({
		queryKey: ['bigmove', 'watchlist'],
		queryFn: async () => {
			if (!auth.isSignedIn) return [];
			const res = await fetch('/api/watchlist');
			if (!res.ok) return [];
			const rows = (await res.json()) as { symbol: string }[];
			return rows.map((r) => r.symbol.toUpperCase());
		},
		enabled: auth.isSignedIn,
		staleTime: 60_000,
		retry: 1
	}));

	// --- Fetch portfolio holdings symbols ---
	const portfolioQ = createQuery<string[]>(() => ({
		queryKey: ['bigmove', 'portfolio'],
		queryFn: async () => {
			if (!auth.isSignedIn) return [];
			const res = await fetch('/api/assets');
			if (!res.ok) return [];
			const data = (await res.json()) as { positions: { symbol: string; is_active: boolean }[] };
			return (data.positions ?? [])
				.filter((p) => p.is_active)
				.map((p) => p.symbol.toUpperCase());
		},
		enabled: auth.isSignedIn,
		staleTime: 30_000,
		retry: 1
	}));

	// --- Merge tracked symbols ---
	const trackedSymbols = $derived.by(() => {
		const set = new Set<string>();
		for (const s of watchlistQ.data ?? []) set.add(s);
		for (const s of portfolioQ.data ?? []) set.add(s);
		return [...set].sort();
	});

	// --- Poll quotes for tracked symbols ---
	const quotesQ = createQuery<QuotesLike>(() => ({
		queryKey: ['bigmove', 'quotes', trackedSymbols],
		queryFn: async () => {
			if (trackedSymbols.length === 0 || !auth.isSignedIn) return {};
			const token = await auth.getToken();
			if (!token) return {};
			return fetchEngineQuotes(trackedSymbols, token) as Promise<QuotesLike>;
		},
		enabled: trackedSymbols.length > 0 && auth.isSignedIn,
		refetchInterval: quoteRefetchMs,
		staleTime: 30_000,
		retry: 1,
		placeholderData: (prev: QuotesLike | undefined) => prev
	}));

	// --- Track which symbols have been alerted (persisted to localStorage daily) ---
	const STORAGE_KEY = 'bigmove-alerted';

	function todayKey(): string {
		return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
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
		if (!quotes) return;

		for (const symbol of trackedSymbols) {
			const q = quotes[symbol];
			if (!q || typeof q.changePercent !== 'number') continue;

			if (Math.abs(q.changePercent) >= MOVE_THRESHOLD && !alerted.has(symbol)) {
				alerted.add(symbol);
				saveAlerted(alerted);
				const isGain = q.changePercent >= 0;
				const pctStr = `${isGain ? '+' : ''}${q.changePercent.toFixed(1)}%`;
				const desc = `Big move detected — now trading at $${q.price.toFixed(2)}`;

				// Persist to DB so it appears in the bell dropdown + /notifications
				// list. NotificationWatcher skips big_move toasts, so no duplicate.
				fetch('/api/notifications', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						type: 'big_move',
						symbol,
						title: `${isGain ? 'Surge' : 'Drop'} detected`,
						message: `${pctStr} — ${desc}`,
						severity: isGain ? 'info' : 'critical',
						action_url: `/stock/${symbol}`
					})
				}).catch(() => {});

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

			// Reset alert when the symbol drops back below threshold so it
			// can re-fire if it crosses again later.
			if (Math.abs(q.changePercent) < MOVE_THRESHOLD - 0.5 && alerted.has(symbol)) {
				alerted.delete(symbol);
				saveAlerted(alerted);
			}
		}
	});
</script>

<!-- Invisible — polling + toast side-effect only -->
