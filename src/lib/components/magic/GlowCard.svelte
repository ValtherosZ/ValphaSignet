<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		children,
		class: className = ''
	}: {
		children: Snippet;
		class?: string;
	} = $props();

	let mouseX = $state(-200);
	let mouseY = $state(-200);

	function onMove(e: MouseEvent) {
		const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
		mouseX = e.clientX - rect.left;
		mouseY = e.clientY - rect.top;
	}

	function onLeave() {
		mouseX = -200;
		mouseY = -200;
	}
</script>

<div
	class="group relative overflow-hidden rounded-2xl {className}"
	onmousemove={onMove}
	onmouseleave={onLeave}
>
	<!-- Glow effect that follows mouse -->
	<div
		class="pointer-events-none absolute -inset-px opacity-0 transition-opacity duration-500 group-hover:opacity-100"
		style="background: radial-gradient(350px circle at {mouseX}px {mouseY}px, var(--ls-accent) / 0.08, transparent 60%);"
	></div>
	<div class="relative">
		{@render children()}
	</div>
</div>
