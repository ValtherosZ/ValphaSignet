<script lang="ts">
	/** Telegram channel badge — blue circle + paper plane (alert channel). */
	let { size = 28 }: { size?: number } = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 48 48"
	xmlns="http://www.w3.org/2000/svg"
	aria-hidden="true"
>
	<circle cx="24" cy="24" r="22" fill="#2AABEE" />
	<path
		d="M35.5 14.6 31 33.4c-.3 1.4-1.2 1.8-2.4 1.1l-6.6-4.9-3.2 3.1c-.35.35-.65.65-1.3.65l.45-6.7L30.8 17.4c.55-.5-.1-.75-.8-.3l-14.3 9-.1.05-6.15-1.9c-1.35-.4-1.35-1.35.3-2l23.9-9.2c1.1-.4 2.1.25 1.75 2z"
		fill="#ffffff"
	/>
</svg>
