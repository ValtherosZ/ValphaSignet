<script lang="ts">
	/** LINE channel badge — green square + LINE wordmark (ValphaSignet alert channel). */
	let { size = 30 }: { size?: number } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 48 48"
	xmlns="http://www.w3.org/2000/svg"
	aria-hidden="true"
>
	<rect width="48" height="48" rx="11" fill="#06C755" />
	<text
		x="24"
		y="30.5"
		text-anchor="middle"
		font-family="Arial, Helvetica, sans-serif"
		font-size="12.5"
		font-weight="900"
		letter-spacing="0.5"
		fill="#ffffff"
	>
		LINE
	</text>
</svg>
