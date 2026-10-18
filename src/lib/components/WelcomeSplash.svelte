<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import Logo from '$lib/components/Logo.svelte';
	import { t } from '$lib/i18n';

	/** First-login welcome splash — per-device one-shot (flag decision, 2026-10-18):
	 * the first session on this device sees the branded splash once; returning
	 * sessions render nothing (self-managing — mount it unconditionally).
	 * Self-dismisses after the entrance animation + short hold; tap/Enter/Space
	 * skips. The xl Logo's `animate` entrance claims the per-tab intro flag, so
	 * the header logo behind the overlay renders statically on reveal. */
	const STORAGE_KEY = 'vs-welcome-shown';
	const AUTO_DISMISS_MS = 2600;
	const FADE_MS = 400;

	let visible = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function dismiss(): void {
		clearTimeout(timer);
		visible = false;
	}

	onMount(() => {
		let seen = true;
		try {
			seen = localStorage.getItem(STORAGE_KEY) === '1';
			// Mark immediately — a reload mid-splash must not replay it.
			localStorage.setItem(STORAGE_KEY, '1');
		} catch {
			// Storage blocked (private mode) — show once per load instead of never.
			seen = false;
		}
		if (seen) return;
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
