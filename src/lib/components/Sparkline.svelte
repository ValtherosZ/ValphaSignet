<script lang="ts">
	interface Props {
		values: number[];
		width?: number;
		height?: number;
		className?: string;
	}

	let { values, width = 96, height = 28, className = '' }: Props = $props();

	const path = $derived.by<{ d: string; up: boolean }>(() => {
		if (!values || values.length < 2) return { d: '', up: true };
		const min = Math.min(...values);
		const max = Math.max(...values);
		const range = max - min || 1;
		const stepX = width / (values.length - 1);
		const pts = values.map((v, i) => [i * stepX, height - ((v - min) / range) * height] as const);
		const d = pts
			.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(2)},${p[1].toFixed(2)}`)
			.join(' ');
		return { d, up: values[values.length - 1] >= values[0] };
	});
</script>

<svg
	viewBox="0 0 {width} {height}"
	{width}
	{height}
	class={className}
	preserveAspectRatio="none"
	aria-hidden="true"
>
	{#if path.d}
		<path
			d={path.d}
			fill="none"
			stroke={path.up ? 'var(--chart-1)' : 'var(--chart-5)'}
			stroke-width="1.5"
			stroke-linejoin="round"
			stroke-linecap="round"
		/>
	{/if}
</svg>
