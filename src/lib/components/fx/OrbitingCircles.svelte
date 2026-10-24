<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * Svelte 5 port of Magic UI's OrbitingCircles (MIT).
	 * Renders any number of orbiter snippets evenly spaced on a circular path
	 * around the center of the (relative, sized) parent container.
	 *
	 * Svelte adaptation: React.Children.map -> an `orbiters: Snippet[]` prop,
	 * because implicit Svelte children arrive as a single snippet.
	 */
	interface Props {
		orbiters: Snippet[];
		/** Orbit radius in px. */
		radius?: number;
		/** Seconds for one revolution at speed 1. */
		duration?: number;
		/** Multiplier: higher = faster (duration / speed). */
		speed?: number;
		/** Orbit counter-clockwise. */
		reverse?: boolean;
		/** Draw the faint circular guide path. */
		path?: boolean;
		/** Orbiter chip size in px. */
		iconSize?: number;
		class?: string;
	}

	let {
		orbiters,
		radius = 160,
		duration = 20,
		speed = 1,
		reverse = false,
		path = true,
		iconSize = 30,
		class: klass = ''
	}: Props = $props();

	const count = $derived(orbiters.length);
	const revolution = $derived(duration / speed);
</script>

{#if path}
	<!-- r in user units == CSS px (no viewBox), same trick as the original -->
	<svg class="orbit-path" aria-hidden="true">
		<circle cx="50%" cy="50%" {radius} />
	</svg>
{/if}

{#each orbiters as orbiter, index}
	{@const angle = (360 / count) * index}
	<div
		class="orbiter {klass}"
		class:counter={reverse}
		style="--duration: {revolution}; --radius: {radius}; --angle: {angle}; --icon-size: {iconSize}px;"
	>
		{@render orbiter()}
	</div>
{/each}

<style>
	.orbit-path {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}

	.orbit-path circle {
		fill: none;
		stroke: currentColor;
		stroke-opacity: 0.1;
		stroke-width: 1;
	}

	.orbiter {
		position: absolute;
		top: 50%;
		left: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--icon-size);
		height: var(--icon-size);
		/* centre the chip on its anchor point regardless of iconSize */
		margin: calc(var(--icon-size) / -2);
		border-radius: 9999px;
		will-change: transform;
		animation: orbit calc(var(--duration) * 1s) linear infinite;
	}

	.orbiter.counter {
		animation-direction: reverse;
	}

	@keyframes orbit {
		0% {
			transform:
				rotate(calc(var(--angle) * 1deg))
				translateY(calc(var(--radius) * 1px))
				rotate(calc(var(--angle) * -1deg));
		}
		100% {
			transform:
				rotate(calc(var(--angle) * 1deg + 360deg))
				translateY(calc(var(--radius) * 1px))
				rotate(calc((var(--angle) * -1deg) - 360deg));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.orbiter {
			animation: none;
		}
	}
</style>
