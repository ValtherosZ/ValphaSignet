import type { Action } from 'svelte/action';
import { inView, animate } from 'motion';

export interface MotionRevealOptions {
	/** Stagger delay in ms. */
	delay?: number;
	/** Vertical lift distance in px. */
	y?: number;
	/** Toggle the reveal entirely (default true). */
	enabled?: boolean;
}

// Elements revealed earlier in this SPA session. Without this, every navigation
// remounted page cards and re-ran the 450ms fade+lift — the "flicker on every
// nav" half of the stacked-entrance jank. The WeakSet keys on the DOM node, so
// a freshly created element (real first mount) still animates; a remount of a
// node the browser retained (BFCache/back-nav) skips straight to visible.
const revealed = new WeakSet<HTMLElement>();

// First hydration pass of a full page load. SSR already painted the content
// (the boot splash is removed at DOMContentLoaded, before hydration), so
// hiding a block that is ALREADY on screen makes it vanish and fade back in —
// a visible flicker. During this pass, blocks inside the viewport are left
// alone; only blocks below the fold are hidden for the scroll reveal. The root
// layout ends the pass once the page has mounted, so later (client-side
// navigation) mounts animate as before. Landing page ("/") only: the app and
// dashboard keep their existing reveal behavior untouched.
let initialPass = typeof location !== 'undefined' && location.pathname === '/';
export function endInitialPass(): void {
	initialPass = false;
}

/**
 * Reveal-on-scroll action powered by `motion` (the framer-motion successor).
 * Fades + lifts the node into place the FIRST time it enters the viewport in
 * this session; subsequent mounts render immediately. Respects
 * prefers-reduced-motion.
 */
export const motionReveal: Action<HTMLElement, MotionRevealOptions | undefined> = (
	node,
	params
) => {
	if (params?.enabled === false) return {};

	if (revealed.has(node)) {
		node.style.opacity = '';
		return {};
	}

	const delay = (params?.delay ?? 0) / 1000;
	const y = params?.y ?? 12;

	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	if (reduce) {
		revealed.add(node);
		return {};
	}

	if (initialPass && typeof window !== 'undefined') {
		const rect = node.getBoundingClientRect();
		if (rect.top < window.innerHeight && rect.bottom > 0) {
			revealed.add(node);
			return {};
		}
	}

	node.style.opacity = '0';

	const stop = inView(node, () => {
		revealed.add(node);
		animate(
			node,
			// @ts-expect-error — `y` is a framer-motion transform shorthand, valid at
			// runtime but omitted from CSSStyleDeclarationWithTransform in the .d.ts.
			{ opacity: [0, 1], y: [y, 0] },
			{ duration: 0.45, delay, easing: [0.22, 1, 0.36, 1] }
		);
	});

	return {
		destroy() {
			stop?.();
		}
	};
};
