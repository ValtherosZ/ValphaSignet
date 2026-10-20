<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import Logo from '$lib/components/Logo.svelte';

	/**
	 * Welcome splash — shows on EVERY page reload (2026-10-20 decision:
	 * demo-friendly, no one-shot flag). Just the logo + a loading line
	 * directly beneath it that fills 0→100% in exactly the auto-dismiss
	 * window — full bar = dashboard appears (users always know how long
	 * is left). Tap/Enter/Space skips. Uses the app's existing loading-bar
	 * visual language (app.html vs-boot-slide / (app) boot gate).
	 */
	const AUTO_DISMISS_MS = 2600;
	const FADE_MS = 400;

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
		<Logo size="xl" linked={false} animate />

		<!-- Loading line under the logo — fills exactly with the auto-dismiss window -->
		<div class="h-1 w-44 overflow-hidden rounded-full bg-muted" aria-hidden="true">
			<div class="vs-splash-bar h-full w-full rounded-full bg-primary"></div>
		</div>
	</button>
{/if}

<style>
	.vs-splash-bar {
		transform-origin: left center;
		transform: scaleX(0);
		animation: vs-splash-fill var(--splash-ms, 2600ms) linear forwards;
	}
	@keyframes vs-splash-fill {
		from {
			transform: scaleX(0);
		}
		to {
			transform: scaleX(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.vs-splash-bar {
			animation-duration: 1ms;
		}
	}
</style>
