<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { earningsCalendarQueryOptions } from '$lib/queries/calendar';
	import { createQuery } from '@tanstack/svelte-query';

	const CHECK_INTERVAL = 5 * 60_000;
	const STORAGE_KEY = 'earnings-alerted';

	const portfolio = usePortfolio();

	const today = new Date().toISOString().slice(0, 10);
	const earningsQ = createQuery(() => earningsCalendarQueryOptions(today, today));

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

	function getETParts(): { hours: number; minutes: number } {
		const fmt = new Intl.DateTimeFormat('en-US', {
			timeZone: 'America/New_York',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		});
		const parts = fmt.formatToParts(new Date());
		const h = parseInt(parts.find((p) => p.type === 'hour')?.value || '0', 10);
		const m = parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);
		return { hours: h === 24 ? 0 : h, minutes: m };
	}

	$effect(() => {
		const positions = portfolio.data?.positions ?? [];
		const earnings = earningsQ.data ?? [];
		if (positions.length === 0 || earnings.length === 0) return;

		const held = new Set(positions.filter((p) => p.is_active).map((p) => p.symbol.toUpperCase()));

		const { hours, minutes } = getETParts();
		const etMinutes = hours * 60 + minutes;

		for (const e of earnings) {
			const sym = e.symbol.toUpperCase();
			if (!held.has(sym)) continue;

			// Alert windows (ET):
			// BMO → 8:30–9:30 (market opens 9:30)
			// AMC → 15:00–16:00 (market closes 16:00)
			// null → 8:30–9:30 (default)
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
			}
		}
	});

	let interval: ReturnType<typeof setInterval> | null = null;

	$effect(() => {
		interval = setInterval(() => {
			alerted = loadAlerted();
			portfolio.refetch();
			earningsQ.refetch();
		}, CHECK_INTERVAL);

		return () => {
			if (interval) clearInterval(interval);
		};
	});
</script>

<!-- Invisible — polls holdings + earnings, fires toast 1h before earnings -->
