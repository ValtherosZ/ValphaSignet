<script lang="ts">
	let {
		children,
		class: className = ''
	}: {
		children: import('svelte').Snippet;
		class?: string;
	} = $props();
</script>

<span class="animated-gradient-text {className}">
	{@render children()}
</span>

<style>
	.animated-gradient-text {
		background: linear-gradient(
			90deg,
			var(--ls-accent) 0%,
			var(--ls-accent-2) 25%,
			var(--ls-accent) 50%,
			var(--ls-accent-2) 75%,
			var(--ls-accent) 100%
		);
		background-size: 200% 100%;
		-webkit-background-clip: text;
		background-clip: text;
		-webkit-text-fill-color: transparent;
		animation: gradient-pan 4s linear infinite;
	}

	@keyframes gradient-pan {
		to { background-position: 200% center; }
	}
</style>
