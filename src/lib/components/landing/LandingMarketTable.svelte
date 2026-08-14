<script lang="ts">
	import {
		constructTable,
		createColumnHelper,
		createSortedRowModel,
		rowSortingFeature,
		sortFn_alphanumeric,
		sortFn_basic,
		tableFeatures,
		type SortingState
	} from '@tanstack/table-core';
	import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import TextReveal from '$lib/components/magic/TextReveal.svelte';
	import { mockMarket, type MockMarketRow } from '$lib/data/mock-market';
	import * as Table from '$lib/components/ui/table';

	type Features = typeof features;

	const features = tableFeatures({
		coreReactivityFeature: storeReactivityBindings(),
		rowSortingFeature,
		sortedRowModel: createSortedRowModel(),
		sortFns: { basic: sortFn_basic, alphanumeric: sortFn_alphanumeric }
	});

	const helper = createColumnHelper<Features, MockMarketRow>();
	const columns = helper.columns([
		helper.accessor('symbol', { header: 'Symbol' }),
		helper.accessor('price', { header: 'Last' }),
		helper.accessor('change', { header: 'Change %' }),
		helper.accessor('volume', { header: 'Volume' }),
		helper.accessor('sector', { header: 'Sector' })
	]);

	// Sorting state lives in a rune; the table instance is rebuilt (cheap for a
	// small dataset) whenever it changes — a simple SSR-safe Svelte 5 binding
	// that needs no framework adapter.
	let sorting = $state<SortingState>([{ id: 'change', desc: true }]);

	const table = $derived(
		constructTable({
			features,
			columns,
			data: mockMarket,
			getRowId: (row) => row.symbol,
			initialState: { sorting },
			enableSortingRemoval: false
		})
	);

	function toggleSort(id: string): void {
		const current = sorting[0];
		sorting = current?.id === id ? [{ id, desc: !current.desc }] : [{ id, desc: false }];
	}

	function sortDirOf(id: string): 'asc' | 'desc' | false {
		const current = sorting[0];
		return current?.id === id ? (current.desc ? 'desc' : 'asc') : false;
	}

	const columnMeta = [
		{ id: 'symbol', label: 'Symbol', align: 'left' },
		{ id: 'price', label: 'Last', align: 'right' },
		{ id: 'change', label: 'Change %', align: 'right' },
		{ id: 'volume', label: 'Volume', align: 'right' },
		{ id: 'sector', label: 'Sector', align: 'left' }
	] as const;

	const fmtPrice = (n: number) =>
		n.toLocaleString('en-US', {
			style: 'currency',
			currency: 'USD',
			maximumFractionDigits: n >= 1000 ? 0 : 2
		});
	const fmtPct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
	const fmtVol = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
</script>

<section id="market" class="px-6 py-24">
	<div class="mx-auto max-w-6xl">
		<div use:motionReveal class="mx-auto mb-14 max-w-2xl text-center">
			<span class="text-sm font-semibold uppercase tracking-[0.2em] text-[var(--ls-accent)]">
				Live market pulse
			</span>
			<TextReveal
				text="Every move. One table."
				class="mt-3 block font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl"
			/>
			<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
				The same quote engine that tracks your portfolio — tap any column to sort the market.
			</p>
		</div>

		<div use:motionReveal={{ delay: 120 }} class="glass-card overflow-hidden rounded-2xl">
			<Table.Root class="w-full caption-bottom text-sm">
				<Table.Header>
					<Table.Row class="hover:bg-transparent">
						{#each columnMeta as col (col.id)}
							{@const dir = sortDirOf(col.id)}
							<Table.Head
								class="{col.align === 'right' ? 'text-right' : ''} select-none"
								aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
							>
								<button
									type="button"
									onclick={() => toggleSort(col.id)}
									class="inline-flex items-center gap-1 font-semibold uppercase tracking-wide text-[var(--ls-text-muted)] transition-colors hover:text-[var(--ls-text)] {col.align ===
									'right'
										? 'flex-row-reverse'
										: ''}"
								>
									{col.label}
									{#if dir === 'asc'}
										<ChevronUp class="size-3.5 text-[var(--ls-accent)]" />
									{:else if dir === 'desc'}
										<ChevronDown class="size-3.5 text-[var(--ls-accent)]" />
									{:else}
										<ChevronsUpDown class="size-3.5 opacity-40" />
									{/if}
								</button>
							</Table.Head>
						{/each}
					</Table.Row>
				</Table.Header>
				<Table.Body>
					{#each table.getRowModel().rows as row (row.id)}
						{@const change = row.getValue<number>('change')}
						<Table.Row class="border-[var(--ls-border)] transition-colors hover:bg-[var(--ls-card)]/60">
							<Table.Cell class="font-medium">
								<div class="font-semibold text-[var(--ls-text)]">{row.getValue('symbol')}</div>
								<div class="text-xs text-[var(--ls-text-muted)]">{row.original.name}</div>
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums text-[var(--ls-text)]">
								{fmtPrice(row.getValue<number>('price'))}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums font-semibold" style="color: var({change >= 0 ? '--ls-up' : '--ls-down'});">
								{change >= 0 ? '▲' : '▼'} {fmtPct(change)}
							</Table.Cell>
							<Table.Cell class="text-right tabular-nums text-[var(--ls-text-secondary)]">
								{fmtVol.format(row.getValue<number>('volume'))}
							</Table.Cell>
							<Table.Cell class="text-[var(--ls-text-secondary)]">{row.getValue('sector')}</Table.Cell>
						</Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
		<p class="mt-4 text-center text-xs text-[var(--ls-text-muted)]">
			Illustrative data — sign up to track your real portfolio in real time.
		</p>
	</div>
</section>
