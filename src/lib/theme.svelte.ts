/**
 * Landing theme store — dark/light toggle scoped to the marketing page.
 *
 * Persistence mirrors the i18n pattern (cookie, read by the +page.ts load)
 * so SSR renders the correct `theme-*` class on first byte: no flash of
 * wrong theme. The app (dashboard) is unaffected — only `.landing-theme`
 * markup consumes this.
 */
import { writable } from 'svelte/store';
import { browser } from '$app/environment';

export type LandingTheme = 'dark' | 'light';

export const COOKIE_NAME = 'vs_theme';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export const landingTheme = writable<LandingTheme>('light');

/** Initialize from the SSR/cookie-resolved value. Called once on mount. */
export function initLandingTheme(t: LandingTheme): void {
	landingTheme.set(t);
}

/** Set reactively + persist to cookie so the next SSR load agrees. */
export function setLandingTheme(t: LandingTheme): void {
	landingTheme.set(t);
	if (browser) {
		document.cookie = `${COOKIE_NAME}=${t}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
		// Keep the browser chrome (address bar tint) in sync.
		document
			.querySelector('meta[name="theme-color"]')
			?.setAttribute('content', t === 'dark' ? '#0d0d0d' : '#faf9f7');
	}
}

/** Meta theme-color content for a given theme (used by +page.svelte head). */
export function themeColorFor(t: LandingTheme): string {
	return t === 'dark' ? '#0d0d0d' : '#faf9f7';
}
