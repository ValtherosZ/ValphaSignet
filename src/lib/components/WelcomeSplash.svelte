<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import Logo from '$lib/components/Logo.svelte';
	import { t } from '$lib/i18n';

	/** Welcome splash — shows on EVERY page reload (2026-10-20 decision:
	 * demo-friendly, no one-shot flag anymore). Self-dismisses after the
	 * entrance animation + short hold; tap/Enter/Space skips. The xl Logo's
	 * `animate` entrance claims the per-tab intro flag, so the header logo
	 * behind the overlay renders statically on reveal. */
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
		class="fixed inset-0 z-[100] flex min-h-dvh w-full cursor-default flex-col items-center justify-center gap-6 bg-background px-4 text-center outline-none"
		transition:fade={{ duration: FADE_MS }}
		onclick={dismiss}
		aria-label="Continue"
	>
		<Logo size="xl" linked={false} animate />
		<div class="space-y-1.5">
			<h1 class="text-2xl font-semibold tracking-tight">{$t('welcome.title')}</h1>
			<p class="text-sm text-muted-foreground">{$t('landing.footer.tagline')}</p>
		</div>
		<span class="absolute bottom-8 text-xs text-muted-foreground/70">
			{$t('welcome.tapToContinue')}
		</span>
	</button>
{/if}
