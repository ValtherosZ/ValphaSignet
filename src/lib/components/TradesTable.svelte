<script lang="ts">
	import {
		createTable,
		tableFeatures,
		rowSortingFeature,
		createSortedRowModel,
		columnFilteringFeature,
		createFilteredRowModel,
		filterFn_includesString,
		type ColumnDef,
		type SortingState,
		type ColumnFiltersState,
		type Updater
	} from '@tanstack/svelte-table';
	import * as Table from '$lib/components/ui/table';
	import { Input } from '$lib/components/ui/input';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import StockLogo from './StockLogo.svelte';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import type { EquityTrade } from '$lib/queries/equity';
	import { lang, locale } from '$lib/i18n';

	interface Props {
		/** Full ClosedTrade rows or the minimal EquityTrade rows (/analytics equity source). */
		trades: EquityTrade[];
		/** Show the symbol filter input (default true). */
		showSearch?: boolean;
		/** Initial sort (default: closed_at desc — newest first). */
		initialSorting?: SortingState;
		/** Show skeleton rows instead of data. */
		isPending?: boolean;
		/** Empty-state message. */
		emptyMessage?: string;
		/** Sorted + filtered output (for exports). */
		visibleRows?: EquityTrade[];
	}

	let {
		trades,
		showSearch = true,
		initialSorting = [{ id: 'closed_at', desc: true }],
		isPending = false,
		emptyMessage = 'No closed trades yet.',
		visibleRows = $bindable([])
	}: Props = $props();

	// Features/row-models/columns are static — only `data` flows through a
	// getter so the adapter's $effect.pre sync re-reads the current rune value.
	const features = tableFeatures({
		rowSortingFeature,
		sortedRowModel: createSortedRowModel(),
		columnFilteringFeature,
		filteredRowModel: createFilteredRowModel()
	});

	const columns: ColumnDef<typeof features, EquityTrade>[] = [
		{
			id: 'symbol',
			accessorFn: (t) => t.symbol,
			header: 'Symbol',
			filterFn: filterFn_includesString
		},
		{ id: 'entry_price', accessorFn: (t) => t.entry_price, header: 'Entry' },
		{ id: 'exit_price', accessorFn: (t) => t.exit_price, header: 'Exit' },
		{ id: 'quantity', accessorFn: (t) => t.quantity, header: 'Qty' },
		{ id: 'pnl', accessorFn: (t) => t.pnl, header: 'P&L' },
		{ id: 'pnl_percent', accessorFn: (t) => t.pnl_percent, header: 'P&L %' },
		{ id: 'closed_at', accessorFn: (t) => t.closed_at, header: 'Closed' }
	];

	/** Header labels + alignment, keyed by column id (rendering is ours, not FlexRender's). */
	const LABEL: Record<string, string> = Object.fromEntries(
		columns.map((c) => [c.id as string, typeof c.header === 'string' ? c.header : (c.id as string)])
	);
	const ALIGN: Record<string, 'left' | 'right'> = {
		entry_price: 'right',
		exit_price: 'right',
		quantity: 'right',
		pnl: 'right',
		pnl_percent: 'right'
	};

	// Svelte-owned controlled slices (sorting + symbol filter).
	// Deliberate initial capture: the prop seeds local sort state once per mount.
	// svelte-ignore state_referenced_locally
	let sorting = $state<SortingState>(initialSorting);
	let columnFilters = $state<ColumnFiltersState>([]);
	let query = $state('');

	const updateSorting = (u: Updater<SortingState>) => {
		sorting = typeof u === 'function' ? u(sorting) : u;
	};
	const updateFilters = (u: Updater<ColumnFiltersState>) => {
		columnFilters = typeof u === 'function' ? u(columnFilters) : u;
	};

	const table = createTable({
		features,
		columns,
		get data() {
			return trades;
		},
		state: {
			get sorting() {
				return sorting;
			},
			get columnFilters() {
				return columnFilters;
			}
		},
		onSortingChange: updateSorting,
		onColumnFiltersChange: updateFilters
	});

	// Search box → symbol column filter (undefined clears it).
	$effect(() => {
		const q = query.trim();
		table.getColumn('symbol')?.setFilterValue(q ? q : undefined);
	});

	// Publish the sorted + filtered rows to the caller (exports read this).
	$effect(() => {
		visibleRows = table.getRowModel().rows.map((r) => r.original);
	});

	const currency = (n: number | undefined) =>
		typeof n === 'number'
			? n.toLocaleString(locale($lang), { style: 'currency', currency: 'USD', maximumFractionDigits: 2 })
			: '—';
	const signedCurrency = (n: number | undefined) =>
		typeof n === 'number' ? `${n >= 0 ? '+' : '−'}${currency(Math.abs(n))}` : '—';
	const signedPercent = (n: number | undefined) =>
		typeof n === 'number' ? `${n >= 0 ? '+' : ''}${n.toFixed(2)}%` : '—';
	const fmtDate = (iso: string) =>
		new Date(iso).toLocaleDateString(locale($lang), { month: 'short', day: 'numeric', year: 'numeric' });

	function sortIcon(id: string): typeof ChevronsUpDown {
		const dir = table.getColumn(id)?.getIsSorted();
		if (!dir) return ChevronsUpDown;
		return dir === 'asc' ? ChevronUp : ChevronDown;
	}
</script>

<div class="flex flex-col gap-3">
	{#if showSearch}
		<div class="relative max-w-xs">
			<Input
				type="search"
				bind:value={query}
				placeholder="Filter by symbol…"
				class="pl-3"
				autocomplete="off"
			/>
		</div>
	{/if}
	<div class="overflow-x-auto">
		<Table.Root class="w-full text-sm">
			<Table.Header>
				{#each table.getHeaderGroups() as group (group.id)}
					<Table.Row class="bg-transparent hover:bg-transparent">
						{#each group.headers as header (header.id)}
							{@const align = ALIGN[header.column.id] ?? 'left'}
							{@const Icon = sortIcon(header.column.id)}
							<Table.Head
								class="px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground {align === 'right' ? 'text-right' : 'text-left'}"
							>
								<button
									type="button"
									class="inline-flex items-center gap-1 hover:text-foreground {align === 'right' ? 'flex-row-reverse' : ''}"
									onclick={header.column.getToggleSortingHandler()}
								>
									{LABEL[header.column.id] ?? header.column.id}
									<Icon class="h-3 w-3 {header.column.getIsSorted() ? 'opacity-100' : 'opacity-40'}" />
								</button>
							</Table.Head>
						{/each}
					</Table.Row>
				{/each}
			</Table.Header>
			<Table.Body>
				{#if isPending}
					{#each Array(4) as _, i (i)}
						<Table.Row>
							{#each columns as __ (__.id)}
								<Table.Cell class="px-3 py-2"><Skeleton class="h-4 w-16" /></Table.Cell>
							{/each}
						</Table.Row>
					{/each}
				{:else if table.getRowModel().rows.length > 0}
					{#each table.getRowModel().rows as row (row.id)}
						{@const t = row.original}
						<Table.Row>
							<Table.Cell class="px-3 py-2">
								<span class="flex items-center gap-2 font-semibold">
									<StockLogo symbol={t.symbol} size="sm" />
									{t.symbol}
								</span>
							</Table.Cell>
							<Table.Cell class="px-3 py-2 text-right tabular-nums">{currency(t.entry_price)}</Table.Cell>
							<Table.Cell class="px-3 py-2 text-right tabular-nums">{currency(t.exit_price)}</Table.Cell>
							<Table.Cell class="px-3 py-2 text-right tabular-nums">{t.quantity ?? '—'}</Table.Cell>
							<Table.Cell class="px-3 py-2 text-right tabular-nums {t.pnl >= 0 ? 'text-chart-1' : 'text-chart-5'}">
								{signedCurrency(t.pnl)}
							</Table.Cell>
							<Table.Cell class="px-3 py-2 text-right tabular-nums {t.pnl >= 0 ? 'text-chart-1' : 'text-chart-5'}">
								{signedPercent(t.pnl_percent)}
							</Table.Cell>
							<Table.Cell class="px-3 py-2 text-muted-foreground">{fmtDate(t.closed_at)}</Table.Cell>
						</Table.Row>
					{/each}
				{:else}
					<Table.Row>
						<Table.Cell colspan={columns.length} class="px-3 py-6 text-center text-sm text-muted-foreground">
							{query ? `No trades match "${query}".` : emptyMessage}
						</Table.Cell>
					</Table.Row>
				{/if}
			</Table.Body>
		</Table.Root>
	</div>
</div>
