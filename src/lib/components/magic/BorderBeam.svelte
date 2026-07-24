<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		children,
		duration = 8,
		size = 200,
		colorFrom = '#0d9488',
		colorTo = '#f59e0b',
		class: className = ''
	}: {
		children: Snippet;
		duration?: number;
		size?: number;
		colorFrom?: string;
		colorTo?: string;
		class?: string;
	} = $props();
</script>

<div class="relative rounded-2xl {className}">
	<div
		class="pointer-events-none absolute -inset-px rounded-2xl"
		style="overflow: hidden;"
	>
		<div
			class="absolute -inset-[1000%]"
			style="animation: border-beam {duration}s linear infinite;
				background: conic-gradient(from 0deg at 50% 50%, transparent 0deg, {colorFrom} {size}deg, {colorTo} {size + 60}deg, transparent {size + 120}deg);"
		></div>
	</div>
	<div class="relative rounded-2xl bg-[var(--ls-card)]">
		{@render children()}
	</div>
</div>

<style>
	@keyframes border-beam {
		to { transform: rotate(360deg); }
	}
</style>
