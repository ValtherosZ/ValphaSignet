import { theme } from '$lib/store/theme.svelte';

export function resolveCssVar(name: string, fallback: string): string {
	if (typeof window === 'undefined') return fallback;
	theme.current;
	const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return value || fallback;
}
