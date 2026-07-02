<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import Star from '@lucide/svelte/icons/star';
	import { earningsCalendarQueryOptions, type EarningsCalendarItem } from '$lib/queries/calendar';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';

	type RangeKey = 'week' | 'next' | '30d';

	const RANGES: { value: RangeKey; label: string }[] = [
		{ value: 'week', label: 'This Week' },
		{ value: 'next', label: 'Next Week' },
		{ value: '30d', label: 'Next 30 Days' },
	];

	let range = $state<RangeKey>('week');
	const portfolio = usePortfolio();

	function fmtDate(d: Date): string {
		return d.toISOString().split('T')[0];
	}

	const { from, to } = $derived.by(() => {
		const now = new Date();
		const day = now.getDay();
		const monday = new Date(now);
		monday.setDate(now.getDate() - ((day + 6) % 7));
		if (range === 'week') {
			const sunday = new Date(monday);
			sunday.setDate(monday.getDate() + 6);
			return { from: fmtDate(monday), to: fmtDate(sunday) };
		}
		if (range === 'next') {
			const nextMon = new Date(monday);
			nextMon.setDate(monday.getDate() + 7);
			const nextSun = new Date(nextMon);
			nextSun.setDate(nextMon.getDate() + 6);
			return { from: fmtDate(nextMon), to: fmtDate(nextSun) };
		}
		const end = new Date(now);
		end.setDate(now.getDate() + 30);
		return { from: fmtDate(now), to: fmtDate(end) };
	});

	const earningsQuery = createQuery(() => earningsCalendarQueryOptions(from, to));

	const holdingsSymbols = $derived(
		new Set((portfolio.data?.positions ?? []).map((p) => p.symbol))
	);

	const grouped = $derived.by(() => {
		const map = new Map<string, EarningsCalendarItem[]>();
		for (const e of earningsQuery.data ?? []) {
			const arr = map.get(e.date) ?? [];
			arr.push(e);
			map.set(e.date, arr);
		}
		return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	});

	function fmtDayHeader(dateStr: string): string {
		const d = new Date(dateStr + 'T00:00:00');
		return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
	}

	const loading = $derived(earningsQuery.isPending);
</script>

<div class="space-y-6">
	<h1 class="text-2xl font-semibold">Earnings Calendar</h1>

	<div class="flex gap-2">
		{#each RANGES as r (r.value)}
			<Button
				size="sm"
				variant={range === r.value ? 'default' : 'outline'}
				onclick={() => (range = r.value)}
			>
				{r.label}
			</Button>
		{/each}
	</div>

	{#if loading}
		<div class="space-y-4">
			{#each Array(3) as _, i (i)}
				<Skeleton class="h-20 w-full" />
			{/each}
		</div>
	{:else if earningsQuery.isError}
		<Alert variant="destructive">
			<AlertCircle class="size-4" />
			<AlertDescription>Failed to load earnings calendar.</AlertDescription>
		</Alert>
	{:else if grouped.length === 0}
		<Card>
			<CardContent>
				<p class="py-8 text-center text-sm text-muted-foreground">
					No major earnings reports in this period.
				</p>
			</CardContent>
		</Card>
	{:else}
		<div class="space-y-4">
			{#each grouped as [date, items] (date)}
				<div>
					<h2 class="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
						{fmtDayHeader(date)}
					</h2>
					<Card>
						<CardContent class="divide-y p-0">
							{#each items as e (e.symbol + e.date)}
								{@const isHeld = holdingsSymbols.has(e.symbol)}
								<div
									class="flex items-center gap-3 px-4 py-3 transition-colors {isHeld
										? 'bg-emerald-500/5'
										: ''}"
								>
									<div class="flex min-w-[120px] flex-col">
										<div class="flex items-center gap-1.5">
											<span class="font-semibold">{e.symbol}</span>
											{#if isHeld}
												<Star class="size-3 fill-amber-400 text-amber-400" />
											{/if}
										</div>
										<span class="truncate text-xs text-muted-foreground">{e.name}</span>
									</div>

									{#if e.time}
										<Badge variant="secondary" class="text-[10px] uppercase">
											{e.time === 'BMO' ? 'Pre' : 'Post'}
										</Badge>
									{/if}

									<div class="ml-auto flex items-center gap-2 text-sm">
										<span class="text-xs text-muted-foreground">EPS</span>
										<span class="font-medium tabular-nums">
											{e.epsEstimated != null ? `est ${e.epsEstimated.toFixed(2)}` : '—'}
										</span>
									</div>
								</div>
							{/each}
						</CardContent>
					</Card>
				</div>
			{/each}
		</div>

		<p class="text-center text-xs text-muted-foreground">
			{earningsQuery.data?.length ?? 0} earnings from major companies (market cap > $10B)
		</p>
	{/if}
</div>
