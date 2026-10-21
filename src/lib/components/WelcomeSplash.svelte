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
	const AUTO_DISMISS_MS = 2200;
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
		/* Two layers of smoothness (2026-10-21):
		   1. clip-path reveal with easeInOut timing — eased motion reads
		      as fluid to the eye (linear read robotic).
		   2. The gradient is 200% wide and its background-position flows
		      left->right forever — colors stream through the revealed
		      area continuously ("สีวิ่ง") like liquid in a pipe. */
		clip-path: inset(0 100% 0 0);
		animation:
			vs-splash-fill var(--splash-ms, 2200ms) cubic-bezier(0.65, 0, 0.35, 1) forwards,
			vs-splash-flow 900ms linear infinite;
		background: linear-gradient(90deg, #0d9488 0%, #22c55e 25%, #eab308 50%, #f97316 75%, #0d9488 100%);
		background-size: 200% 100%;
		will-change: clip-path, background-position;
	}
	@keyframes vs-splash-fill {
		from {
			clip-path: inset(0 100% 0 0);
		}
		to {
			clip-path: inset(0 0 0 0);
		}
	}
	@keyframes vs-splash-flow {
		from {
			background-position: 0% 0;
		}
		to {
			background-position: -200% 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.vs-splash-bar {
			animation-duration: 1ms;
		}
	}
</style>
