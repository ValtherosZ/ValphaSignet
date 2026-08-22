<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { earningsCalendarQueryOptions } from '$lib/queries/calendar';
	import { createQuery } from '@tanstack/svelte-query';
	import { bff } from '$lib/api-client/index';

	const CHECK_INTERVAL = 5 * 60_000;
	const STORAGE_KEY = 'earnings-alerted';

	const portfolio = usePortfolio();
	const watchlist = useWatchlist();

	function todayStr(): string {
		return new Date().toISOString().slice(0, 10);
	}

	const earningsQ = createQuery(() => earningsCalendarQueryOptions(todayStr(), todayStr()));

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
	let tick = $state(0);

	function getETMinutes(): number {
		const fmt = new Intl.DateTimeFormat('en-US', {
			timeZone: 'America/New_York',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		});
		const parts = fmt.formatToParts(new Date());
		const h = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10);
		const m = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);
		return (h === 24 ? 0 : h) * 60 + m;
	}

	async function fetchAIInsight(symbol: string): Promise<string | null> {
		try {
			// SDK transport; graceful null on failure (watcher semantics).
			try {
				const data = await bff<{ insight?: string | null }>(
					`/api/earnings-insight?symbol=${encodeURIComponent(symbol)}`
				);
				return data.insight ?? null;
			} catch {
				return null;
			}
		} catch {
			return null;
		}
	}

	$effect(() => {
		void tick;

		const positions = portfolio.data?.positions ?? [];
		const wl = watchlist.data ?? [];
		const earnings = earningsQ.data ?? [];

		const tracked = new Set([
			...positions.filter((p) => p.is_active).map((p) => p.symbol.toUpperCase()),
			...wl.map((w) => w.symbol.toUpperCase())
		]);

		if (tracked.size === 0 || earnings.length === 0) return;

		const etMinutes = getETMinutes();
		const today = todayStr();

		for (const e of earnings) {
			const sym = e.symbol.toUpperCase();
			if (!tracked.has(sym)) continue;

			const isBMO = e.time === 'BMO' || !e.time;
			const startMin = isBMO ? 8 * 60 + 30 : 15 * 60;
			const endMin = isBMO ? 9 * 60 + 30 : 16 * 60;

			const inWindow = etMinutes >= startMin && etMinutes < endMin;
			const key = `${sym}:${today}`;

			if (inWindow && !alerted.has(key)) {
				alerted.add(key);
				saveAlerted(alerted);

				const label = isBMO ? 'before market open' : 'after market close';
				toast.warning(`⏰ ${sym} earnings in less than 1 hour`, {
					description: `Reports ${label}`,
					duration: 10_000,
					action: {
						label: `View ${sym}`,
						onClick: () => goto(`/stock/${sym}`)
					}
				});

				fetchAIInsight(sym).then((insight) => {
					if (insight) {
						toast.warning(`⏰ ${sym} earnings in less than 1 hour`, {
							description: `AI: ${insight}`,
							duration: 10_000,
							action: {
								label: `View ${sym}`,
								onClick: () => goto(`/stock/${sym}`)
							}
						});
					}
				});
			}
		}
	});

	$effect(() => {
		const interval = setInterval(() => {
			tick++;
			alerted = loadAlerted();
		}, CHECK_INTERVAL);

		return () => clearInterval(interval);
	});
</script>

<!-- Invisible — polls holdings + watchlist + earnings, fires AI-enhanced toast 1h before earnings -->
