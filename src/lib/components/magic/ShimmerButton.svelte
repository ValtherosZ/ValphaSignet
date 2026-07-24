<script lang="ts" module>
	/**
	 * A button with a moving shimmer light effect.
	 * Zero dependencies — pure CSS animation.
	 */
</script>

<script lang="ts">
	let {
		children,
		href,
		onclick,
		class: className = ''
	}: {
		children: import('svelte').Snippet;
		href?: string;
		onclick?: (e: MouseEvent) => void;
		class?: string;
	} = $props();
</script>

{#if href}
	<a {href} {onclick} class="shimmer-btn group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl px-6 py-3 font-semibold text-white {className}">
		<span class="shimmer-btn-bg absolute inset-0 bg-gradient-to-r from-[var(--ls-accent)] to-[var(--ls-accent-2)]"></span>
		<span class="shimmer-btn-light absolute inset-0 opacity-0 group-hover:opacity-100"></span>
		<span class="relative z-10 flex items-center gap-2">{@render children()}</span>
	</a>
{:else}
	<button {onclick} class="shimmer-btn group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-xl px-6 py-3 font-semibold text-white {className}">
		<span class="shimmer-btn-bg absolute inset-0 bg-gradient-to-r from-[var(--ls-accent)] to-[var(--ls-accent-2)]"></span>
		<span class="shimmer-btn-light absolute inset-0 opacity-0 group-hover:opacity-100"></span>
		<span class="relative z-10 flex items-center gap-2">{@render children()}</span>
	</button>
{/if}

<style>
	.shimmer-btn {
		transition: transform 0.2s ease;
	}
	.shimmer-btn:hover {
		transform: translateY(-1px);
	}
	.shimmer-btn-light {
		background: linear-gradient(
			110deg,
			transparent 25%,
			rgba(255, 255, 255, 0.4) 50%,
			transparent 75%
		);
		background-size: 200% 100%;
		animation: shimmer-pan 1.5s ease-in-out infinite;
	}
	@keyframes shimmer-pan {
		0% { background-position: 200% 0; }
		100% { background-position: -200% 0; }
	}
</style>
