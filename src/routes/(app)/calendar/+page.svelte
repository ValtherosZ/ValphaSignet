<script lang="ts">
	import { createQuery, useHydrate } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { startOfMonth, endOfMonth, startOfWeek, endOfWeek, format, addMonths } from 'date-fns';
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Alert, AlertDescription } from '$lib/components/ui/alert';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Tabs, TabsContent, TabsList, TabsTrigger } from '$lib/components/ui/tabs';
	import {
		Sheet,
		SheetContent,
		SheetHeader,
		SheetTitle,
		SheetDescription
	} from '$lib/components/ui/sheet';
	import AlertCircle from '@lucide/svelte/icons/alert-circle';
	import Star from '@lucide/svelte/icons/star';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import EarningsMonthGrid from '$lib/components/EarningsMonthGrid.svelte';
	import { earningsCalendarQueryOptions, type EarningsCalendarItem } from '$lib/queries/calendar';
	import { economicCalendarQueryOptions, type EconomicEvent } from '$lib/queries/economic-calendar';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { lang, locale } from '$lib/i18n';

	type RangeKey = 'week' | 'next' | '30d';

	const RANGES: { value: RangeKey; label: string }[] = [
		{ value: 'week', label: 'This Week' },
		{ value: 'next', label: 'Next Week' },
		{ value: '30d', label: 'Next 30 Days' }
	];

	const CURRENCY_FLAGS: Record<string, string> = {
		USD: '🇺🇸', EUR: '🇪🇺', GBP: '🇬🇧', JPY: '🇯🇵',
		AUD: '🇦🇺', CAD: '🇨🇦', CHF: '🇨🇭', NZD: '🇳🇿', CNY: '🇨🇳'
	};

	const IMPACT_STYLES: Record<string, { dot: string; text: string; label: string }> = {
		High: { dot: 'bg-red-500', text: 'text-red-500', label: '🔴 High' },
		Medium: { dot: 'bg-orange-500', text: 'text-orange-500', label: '🟠 Medium' },
		Low: { dot: 'bg-gray-400', text: 'text-muted-foreground', label: '⚪ Low' },
		Holiday: { dot: 'bg-blue-500', text: 'text-blue-500', label: '🔵 Holiday' }
	};

	let view = $state('month');
	let range = $state<RangeKey>('week');
	let cursor = $state(new Date());
	let selectedDay = $state<string | null>(null);
	let sheetOpen = $state(false);
	let ecoImpactFilter = $state<string>('all');
	let { data } = $props();
	untrack(() => useHydrate(data.queryClientState));
	const portfolio = usePortfolio();

	const ecoQuery = createQuery(() => economicCalendarQueryOptions(
		ecoImpactFilter === 'all' ? undefined : ecoImpactFilter
	));

	const ecoGrouped = $derived.by(() => {
		const events = ecoQuery.data ?? [];
		const map = new Map<string, EconomicEvent[]>();
		for (const e of events) {
			const day = e.date.split('T')[0];
			const arr = map.get(day) ?? [];
			arr.push(e);
			map.set(day, arr);
		}
		return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	});

	function fmtDate(d: Date): string {
		return d.toISOString().split('T')[0];
	}

	const { from, to } = $derived.by(() => {
		if (view === 'month') {
			return {
				from: format(startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }), 'yyyy-MM-dd'),
				to: format(endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }), 'yyyy-MM-dd')
			};
		}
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

	const byDate = $derived.by(() => {
		const map = new Map<string, EarningsCalendarItem[]>();
		for (const e of earningsQuery.data ?? []) {
			const arr = map.get(e.date) ?? [];
			arr.push(e);
			map.set(e.date, arr);
		}
		return map;
	});

	const grouped = $derived.by(() => {
		return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
	});

	function fmtDayHeader(dateStr: string): string {
		const d = new Date(dateStr + 'T00:00:00');
		return d.toLocaleDateString(locale($lang), { weekday: 'long', month: 'short', day: 'numeric' });
	}

	function openDay(dateStr: string): void {
		selectedDay = dateStr;
		sheetOpen = true;
	}

	function prevMonth(): void {
		cursor = addMonths(cursor, -1);
	}
	function nextMonth(): void {
		cursor = addMonths(cursor, 1);
	}
	function goToday(): void {
		cursor = new Date();
	}
</script>

<div class="space-y-6">
	<h1 class="text-2xl font-semibold">Calendar</h1>

	<Tabs bind:value={view}>
		<TabsList>
			<TabsTrigger value="month">Earnings · Month</TabsTrigger>
			<TabsTrigger value="list">Earnings · List</TabsTrigger>
			<TabsTrigger value="economic">Economic Events</TabsTrigger>
		</TabsList>

		<!-- Month grid view -->
		<TabsContent value="month">
			<div class="mb-4 flex items-center justify-between">
				<Button variant="outline" size="icon-sm" onclick={prevMonth} aria-label="Previous month">
					<ChevronLeft class="size-4" />
				</Button>
				<div class="text-center">
					<div class="text-lg font-semibold">{format(cursor, 'MMMM yyyy')}</div>
					<button
						type="button"
						class="text-xs text-muted-foreground hover:underline"
						onclick={goToday}>Today</button
					>
				</div>
				<Button variant="outline" size="icon-sm" onclick={nextMonth} aria-label="Next month">
					<ChevronRight class="size-4" />
				</Button>
			</div>

			{#if earningsQuery.isPending}
				<Skeleton class="h-[420px] w-full" />
			{:else if earningsQuery.isError}
				<Alert variant="destructive">
					<AlertCircle class="size-4" />
					<AlertDescription>Failed to load earnings calendar.</AlertDescription>
				</Alert>
			{:else if byDate.size === 0 && (ecoQuery.data ?? []).length === 0}
				<Card>
					<CardContent>
						<p class="py-8 text-center text-sm text-muted-foreground">
							No major earnings reports this month.
						</p>
					</CardContent>
				</Card>
			{:else}
			<EarningsMonthGrid
				items={earningsQuery.data ?? []}
				{cursor}
				held={holdingsSymbols}
				economicEvents={ecoQuery.data ?? []}
				onselectday={openDay}
			/>
			{/if}
		</TabsContent>

		<!-- List view -->
		<TabsContent value="list">
			<div class="mb-4 flex gap-2">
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

			{#if earningsQuery.isPending}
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
									{#each items.slice(0, 6) as e (e.symbol + e.date)}
										{@render row(e)}
									{/each}
									{#if items.length > 6}
										<button
											type="button"
											class="flex w-full items-center justify-center gap-1 px-4 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent"
											onclick={() => openDay(date)}
										>
											+{items.length - 6} more — show all
										</button>
									{/if}
								</CardContent>
							</Card>
						</div>
					{/each}
				</div>

				<p class="text-center text-xs text-muted-foreground">
					{earningsQuery.data?.length ?? 0} earnings from major companies (market cap > $10B)
				</p>
			{/if}
		</TabsContent>

		<!-- Economic events view -->
		<TabsContent value="economic">
			<div class="mb-4 flex flex-wrap items-center gap-2">
				{#each ['all', 'High', 'Medium', 'Low'] as f}
					<Button
						size="sm"
						variant={ecoImpactFilter === f ? 'default' : 'outline'}
						onclick={() => (ecoImpactFilter = f)}
					>
						{f === 'all' ? 'All Impact' : IMPACT_STYLES[f]?.label ?? f}
					</Button>
				{/each}
				<span class="ml-auto text-xs text-muted-foreground">
					{ecoQuery.data?.length ?? 0} events this week
				</span>
			</div>

			{#if ecoQuery.isPending}
				<div class="space-y-3">
					{#each Array(4) as _, i (i)}
						<Skeleton class="h-16 w-full" />
					{/each}
				</div>
			{:else if ecoQuery.isError}
				<Alert variant="destructive">
					<AlertCircle class="size-4" />
					<AlertDescription>Failed to load economic calendar.</AlertDescription>
				</Alert>
			{:else if ecoGrouped.length === 0}
				<Card>
					<CardContent>
						<p class="py-8 text-center text-sm text-muted-foreground">
							No economic events this week.
						</p>
					</CardContent>
				</Card>
			{:else}
				<div class="space-y-4">
					{#each ecoGrouped as [date, events] (date)}
						<div>
							<h2 class="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
								{fmtDayHeader(date)}
							</h2>

							<!-- Desktop table -->
							<Card class="hidden md:block">
								<CardContent class="divide-y p-0">
									<div class="grid grid-cols-[auto_50px_80px_1fr_80px_80px] items-center gap-2 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
										<span>Time</span>
										<span>Cur</span>
										<span>Impact</span>
										<span>Event</span>
										<span class="text-right">Forecast</span>
										<span class="text-right">Previous</span>
									</div>
									{#each events as e (e.title + e.date)}
										{@render ecoRow(e)}
									{/each}
								</CardContent>
							</Card>

							<!-- Mobile cards -->
							<div class="space-y-2 md:hidden">
								{#each events as e (e.title + e.date)}
									{@render ecoCard(e)}
								{/each}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</TabsContent>
	</Tabs>

	{#snippet row(e: EarningsCalendarItem)}
		{@const isHeld = holdingsSymbols.has(e.symbol)}
		<div
			class="flex items-center gap-3 px-4 py-3 transition-colors {isHeld ? 'bg-emerald-500/5' : ''}"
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
	{/snippet}

	{#snippet ecoRow(e: EconomicEvent)}
		{@const imp = IMPACT_STYLES[e.impact] ?? IMPACT_STYLES.Low}
		{@const flag = CURRENCY_FLAGS[e.currency] ?? ''}
		{@const time = new Date(e.date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York' })}
		<div class="grid grid-cols-[auto_50px_80px_1fr_80px_80px] items-center gap-2 px-4 py-2.5 text-sm transition-colors hover:bg-accent/30">
			<span class="text-xs tabular-nums text-muted-foreground">{time}</span>
			<span class="text-xs font-medium">{flag} {e.currency}</span>
			<span class="text-xs font-medium {imp.text}">{e.impact}</span>
			<span class="truncate text-xs md:text-sm">{e.title}</span>
			<span class="text-right text-xs tabular-nums text-muted-foreground">{e.forecast || '—'}</span>
			<span class="text-right text-xs tabular-nums text-muted-foreground/70">{e.previous || '—'}</span>
		</div>
	{/snippet}

	{#snippet ecoCard(e: EconomicEvent)}
		{@const imp = IMPACT_STYLES[e.impact] ?? IMPACT_STYLES.Low}
		{@const flag = CURRENCY_FLAGS[e.currency] ?? ''}
		{@const time = new Date(e.date).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/New_York' })}
		<div class="rounded-lg border p-3">
			<div class="flex items-start justify-between gap-2">
				<div class="min-w-0">
					<div class="flex items-center gap-1.5">
						<span class="text-xs font-medium {imp.text}">{e.impact}</span>
						<span class="text-xs text-muted-foreground">·</span>
						<span class="text-xs">{flag} {e.currency}</span>
						<span class="text-xs text-muted-foreground">· {time} ET</span>
					</div>
					<p class="mt-1 text-sm font-medium">{e.title}</p>
				</div>
			</div>
			<div class="mt-2 flex gap-4 text-xs">
				<div>
					<span class="text-muted-foreground">Forecast: </span>
					<span class="tabular-nums font-medium">{e.forecast || '—'}</span>
				</div>
				<div>
					<span class="text-muted-foreground">Previous: </span>
					<span class="tabular-nums text-muted-foreground">{e.previous || '—'}</span>
				</div>
			</div>
		</div>
	{/snippet}

	<Sheet bind:open={sheetOpen}>
		<SheetContent side="right">
			<SheetHeader>
				<SheetTitle>{selectedDay ? fmtDayHeader(selectedDay) : ''}</SheetTitle>
				<SheetDescription>
					{selectedDay ? (byDate.get(selectedDay)?.length ?? 0) : 0} earnings
					{#if selectedDay && (ecoQuery.data ?? []).filter((e) => e.date.split('T')[0] === selectedDay).length > 0}
						· {(ecoQuery.data ?? []).filter((e) => e.date.split('T')[0] === selectedDay).length} economic events
					{/if}
				</SheetDescription>
			</SheetHeader>
			<div class="-mx-1 divide-y overflow-y-auto">
				{#if selectedDay}
					<!-- Earnings -->
					{#each byDate.get(selectedDay) ?? [] as e (e.symbol)}
						{@render row(e)}
					{/each}
					<!-- Economic events -->
					{#each (ecoQuery.data ?? []).filter((e) => e.date.split('T')[0] === selectedDay) as e (e.title + e.date)}
						{@render ecoCard(e)}
					{/each}
				{/if}
			</div>
		</SheetContent>
	</Sheet>
</div>
