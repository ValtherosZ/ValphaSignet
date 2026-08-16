<script lang="ts">
	/**
	 * Dark/light toggle for the landing (cookie-persisted, SSR-safe — see
	 * lib/theme.svelte.ts). Icon-only button with an accessible label.
	 */
	import { Sun, Moon } from '@lucide/svelte/icons';
	import { landingTheme, setLandingTheme } from '$lib/theme.svelte';

	let { compact = false }: { compact?: boolean } = $props();

	const isDark = $derived($landingTheme === 'dark');

	function toggle() {
		setLandingTheme(isDark ? 'light' : 'dark');
	}
</script>

<button
	type="button"
	onclick={toggle}
	aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
	title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
	class="grid size-8 place-items-center rounded-[3px] border border-line text-ink-2 transition-colors hover:border-line-strong hover:text-ink {compact
		? 'size-7'
		: ''}"
>
	{#if isDark}
		<Sun size={15} />
	{:else}
		<Moon size={15} />
	{/if}
</button>
