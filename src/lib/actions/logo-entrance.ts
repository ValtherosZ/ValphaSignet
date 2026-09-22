import type { Action } from 'svelte/action';
import { animate } from 'motion';

/**
 * Logo entrance animation — the "first start" moment of the app shell.
 *
 * The mark pops (scale 0.6→1 with a back-out overshoot + fade), the wordmark
 * slides in ~80ms behind it. Runs ONCE per tab session (sessionStorage flag),
 * so navigations, back-navs, and remounts render the logo immediately — the
 * same anti-flicker discipline as motionReveal. Respects
 * prefers-reduced-motion (skips straight to visible).
 *
 * Session-flag bookkeeping lives at the COMPONENT level (Logo.svelte calls
 * shouldPlayLogoIntro() once for both nodes) — gating inside the action would
 * let the first animated node set the flag and silently skip the second.
 */

const SESSION_FLAG = 'vs_logo_intro';

/** True when the intro has not yet played in this tab session. SSR: false. */
export function shouldPlayLogoIntro(): boolean {
	if (typeof window === 'undefined') return false;
	try {
		return sessionStorage.getItem(SESSION_FLAG) !== '1';
	} catch {
		// Storage blocked (Safari private mode) — fall back to once per load.
		return true;
	}
}

/** Record the intro as played (call once, when the intro starts). */
export function markLogoIntroPlayed(): void {
	try {
		sessionStorage.setItem(SESSION_FLAG, '1');
	} catch {
		/* storage blocked — nothing to record */
	}
}

export interface LogoEntranceOptions {
	/** Master switch — false renders immediately (default true). */
	enabled?: boolean;
	/** 'mark': scale+fade pop. 'wordmark': x-slide+fade. */
	variant: 'mark' | 'wordmark';
	/** Stagger delay in ms (wordmark passes ~80). */
	delay?: number;
}

export const logoEntrance: Action<HTMLElement, LogoEntranceOptions | undefined> = (
	node,
	params
) => {
	if (!params || params.enabled === false || typeof window === 'undefined') return {};

	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return {};

	const delay = (params.delay ?? 0) / 1000;
	node.style.opacity = '0';

	if (params.variant === 'mark') {
		animate(
			node,
			// @ts-expect-error — `scale` is a motion transform shorthand, valid at
			// runtime but omitted from CSSStyleDeclarationWithTransform in the .d.ts.
			{ opacity: [0, 1], scale: [0.6, 1] },
			// Back-out overshoot (y > 1) = spring-pop feel with keyframes.
			{ duration: 0.5, delay, easing: [0.34, 1.56, 0.64, 1] }
		);
	} else {
		animate(
			node,
			// @ts-expect-error — `x` is a motion transform shorthand (see above).
			{ opacity: [0, 1], x: [-12, 0] },
			{ duration: 0.4, delay, easing: [0.22, 1, 0.36, 1] }
		);
	}

	return {};
};
