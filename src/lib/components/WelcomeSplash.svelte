<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';

	/**
	 * Welcome splash — shows on EVERY page reload (2026-10-20 decision:
	 * demo-friendly, no one-shot flag). Just the logo-square image dead
	 * center — no wordmark, no text — with a slim teal loading bar
	 * directly beneath it that fills 0→100% in exactly the auto-dismiss
	 * window: full bar = dashboard appears. Tap/Enter/Space skips.
	 */
	const AUTO_DISMISS_MS = 1600;
	const FADE_MS = 300;

	let visible = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function dismiss(): void {
		clearTimeout(timer);
		visible = false;
	}

	onMount(() => {
		// Every reload gets the splash (no flag) — 2026-10-20 decision.
		visible = true;
		timer = setTimeout(dismiss, AUTO_DISMISS_MS);
		return () => clearTimeout(timer);
	});
</script>

{#if visible}
	<button
		type="button"
		class="fixed inset-0 z-[100] flex min-h-dvh w-full cursor-default flex-col items-center justify-center gap-8 bg-background px-4 outline-none"
		transition:fade={{ duration: FADE_MS }}
		onclick={dismiss}
		aria-label="Continue"
	>
		<!-- logo only — bigger, no border/rounding/shadow -->
		<img
			src="/logo-square.png"
			alt="ValphaSignet"
			class="size-36"
		/>

		<!-- loading line under the logo — fills exactly with the auto-dismiss window -->
		<div class="h-1.5 w-44 overflow-hidden rounded-full bg-muted" aria-hidden="true">
			<div class="vs-splash-bar h-full w-full rounded-full"></div>
		</div>
	</button>
{/if}

<style>
	.vs-splash-bar {
		/* clip-path reveal: the gradient sits still and gets unveiled
		   left->right — no stretching, GPU-smooth (scaleX stretched the
		   colors and read as janky). */
		clip-path: inset(0 100% 0 0);
		animation: vs-splash-fill var(--splash-ms, 1600ms) linear forwards;
		background: linear-gradient(90deg, #0d9488 0%, #22c55e 35%, #eab308 68%, #f97316 100%);
		will-change: clip-path;
	}
	@keyframes vs-splash-fill {
		from {
			clip-path: inset(0 100% 0 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.vs-splash-bar {
			animation-duration: 1ms;
		}
	}
</style>
