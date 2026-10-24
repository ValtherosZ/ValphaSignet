<script lang="ts">
	/** Email channel mark — envelope, ink on the paper theme (alert channel). */
	let { size = 28 }: { size?: number } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="#232b2d"
	stroke-width="1.8"
	stroke-linecap="round"
	stroke-linejoin="round"
	xmlns="http://www.w3.org/2000/svg"
	aria-hidden="true"
>
	<rect x="3" y="5" width="18" height="14" rx="2.5" />
	<path d="m3.5 7 7.35 5.6a2 2 0 0 0 2.3 0L20.5 7" />
</svg>
