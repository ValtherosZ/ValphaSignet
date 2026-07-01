import { theme } from '$lib/store/theme.svelte';

/**
 * Resolve a CSS custom property to its computed value, reading from `el` so it
 * picks up the nearest theme scope (e.g. `.dashboard-theme`) rather than always
 * `:root`. Pass the chart's container element so scoped tokens win.
 *
 * Returns `fallback` during SSR, before mount (`el` is null), or when the var is
 * unset. Reads `theme.current` so Svelte 5 `$derived` callers stay reactive.
 */
export function resolveCssVar(name: string, fallback: string, el: HTMLElement | null = null): string {
	if (typeof window === 'undefined' || !el) return fallback;
	theme.current;
	const value = getComputedStyle(el).getPropertyValue(name).trim();
	return value || fallback;
}
