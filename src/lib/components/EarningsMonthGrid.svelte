<script lang="ts">
	import {
		startOfMonth,
		endOfMonth,
		startOfWeek,
		endOfWeek,
		eachDayOfInterval,
		isSameMonth,
		isToday as isDateToday,
		format
	} from 'date-fns';
	import Star from '@lucide/svelte/icons/star';
	import { Badge } from '$lib/components/ui/badge';
	import type { EarningsCalendarItem } from '$lib/queries/calendar';
	import type { EconomicEvent } from '$lib/queries/economic-calendar';

	let {
		items,
		cursor,
		held,
		economicEvents = [],
		onselectday
	}: {
		items: EarningsCalendarItem[];
		cursor: Date;
		held: Set<string>;
		economicEvents?: EconomicEvent[];
		onselectday?: (date: string) => void;
	} = $props();

	const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

	const gridStart = $derived(startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }));
	const gridEnd = $derived(endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }));
	const days = $derived(eachDayOfInterval({ start: gridStart, end: gridEnd }));

	const byDate = $derived.by(() => {
		const m = new Map<string, EarningsCalendarItem[]>();
		for (const it of items) {
			const arr = m.get(it.date) ?? [];
			arr.push(it);
			m.set(it.date, arr);
		}
		return m;
	});

	const ecoByDate = $derived.by(() => {
		const m = new Map<string, EconomicEvent[]>();
		for (const e of economicEvents) {
			const day = e.date.split('T')[0];
			const arr = m.get(day) ?? [];
			arr.push(e);
			m.set(day, arr);
		}
		return m;
	});

	function dayKey(d: Date): string {
		return format(d, 'yyyy-MM-dd');
	}
</script>

<div class="overflow-x-auto">
	<div class="min-w-[320px]">
		<div
			class="grid grid-cols-7 gap-0.5 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
		>
	{#each WEEKDAYS as w (w)}
		<div class="py-1">{w}</div>
	{/each}
</div>

<div class="grid grid-cols-7 gap-0.5">
	{#each days as d (dayKey(d))}
		{@const key = dayKey(d)}
		{@const dayItems = byDate.get(key) ?? []}
		{@const dayEco = (ecoByDate.get(key) ?? []).filter((e) => e.impact === 'High' || e.impact === 'Medium')}
		{@const totalCount = dayItems.length + dayEco.length}
		{@const hasItems = totalCount > 0}
		{@const inMonth = isSameMonth(d, cursor)}
		{@const today = isDateToday(d)}
		<button
			type="button"
			disabled={!hasItems}
			onclick={() => hasItems && onselectday?.(key)}
			class="flex min-h-[68px] flex-col gap-1 rounded-md border p-1 text-left transition-colors {hasItems
				? 'cursor-pointer hover:bg-accent'
				: 'cursor-default'} {today
				? 'border-foreground/40 ring-1 ring-foreground/20'
				: 'border-border'} {inMonth ? '' : 'opacity-40'}"
		>
			<div class="flex items-center justify-between">
				<span class="text-xs font-medium {today ? 'text-foreground' : 'text-muted-foreground'}">
					{format(d, 'd')}
				</span>
				{#if hasItems}
					<Badge variant="secondary" class="h-4 px-1 text-[10px] tabular-nums">
						{totalCount}
					</Badge>
				{/if}
			</div>
			{#if hasItems}
				<div class="flex flex-col gap-0.5">
					<!-- Earnings -->
					{#each dayItems.slice(0, 2) as it (it.symbol + key)}
						{@const isHeld = held.has(it.symbol)}
						<span
							class="flex items-center gap-0.5 truncate text-[10px] font-medium {isHeld
								? 'text-emerald-600 dark:text-emerald-400'
								: 'text-foreground/80'}"
						>
							{#if isHeld}
								<Star class="size-2.5 shrink-0 fill-amber-400 text-amber-400" />
							{/if}
							<span class="truncate">{it.symbol}</span>
						</span>
					{/each}
					<!-- Economic events (High/Medium only on grid) -->
					{#each dayEco.slice(0, 2 - Math.min(dayItems.length, 2)) as e (e.title + key)}
						<span
							class="flex items-center gap-0.5 truncate text-[10px] font-medium {e.impact === 'High'
								? 'text-red-500'
								: 'text-orange-500'}"
						>
							<span class="shrink-0">{e.impact === 'High' ? '🔴' : '🟠'}</span>
							<span class="truncate">{e.currency} {e.title.slice(0, 12)}</span>
						</span>
					{/each}
					{#if totalCount > 2}
						<span class="text-[10px] text-muted-foreground">+{totalCount - 2} more</span>
					{/if}
				</div>
			{/if}
		</button>
	{/each}
	</div>
</div>
</div>
