<script lang="ts">
	import { areaPath, linePath } from '$lib/chart';
	import { drawIn } from '$lib/actions/draw-in';

	let {
		values,
		width = 72,
		height = 22,
		tone = 'positive',
		fill = false,
		class: className = ''
	}: {
		values: number[];
		width?: number;
		height?: number;
		tone?: 'positive' | 'negative' | 'emphasis';
		fill?: boolean;
		class?: string;
	} = $props();

	const stroke = $derived(
		tone === 'negative'
			? 'var(--ls-status-negative)'
			: tone === 'emphasis'
				? 'var(--ls-emphasis)'
				: 'var(--ls-status-positive)'
	);
</script>

<svg
	class={className}
	width={width}
	height={height}
	viewBox={`0 0 ${width} ${height}`}
	fill="none"
	aria-hidden="true"
	preserveAspectRatio="none"
>
	{#if fill}
		<path d={areaPath(values, width, height)} fill={stroke} fill-opacity="0.1" />
	{/if}
	<path
		d={linePath(values, width, height)}
		{stroke}
		stroke-width="1.25"
		stroke-linecap="round"
		stroke-linejoin="round"
		vector-effect="non-scaling-stroke"
		use:drawIn={{ duration: 500 }}
	></path>
</svg>
