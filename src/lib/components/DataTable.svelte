<script lang="ts" generics="T = any">
	import { onMount } from 'svelte';
	import type { DataTableColumn } from '$lib/lit/data-table';

	let {
		data,
		columns,
		gridColumns = '1fr',
		sortable = true,
		class: className = ''
	}: {
		data: T[];
		columns: DataTableColumn<T>[];
		gridColumns?: string;
		sortable?: boolean;
		class?: string;
	} = $props();

	let el: HTMLElement | undefined = $state();

	onMount(() => {
		// Client-only: register the custom element + load Lit (skips SSR).
		void import('$lib/lit/data-table').then(() => syncProps());
	});

	function syncProps() {
		if (!el) return;
		// Complex props can't be DOM attributes — push them as properties.
		(el as any).data = data;
		(el as any).columns = columns;
		(el as any).gridColumns = gridColumns;
		(el as any).sortable = sortable;
	}

	// Re-sync whenever inputs change.
	$effect(() => {
		void data;
		void columns;
		void gridColumns;
		void sortable;
		syncProps();
	});
</script>

<vsl-data-table bind:this={el} class={className}></vsl-data-table>
