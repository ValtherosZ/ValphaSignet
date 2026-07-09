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

/**
 * Reveal-on-scroll action powered by `motion` (the framer-motion successor).
 * Fades + lifts the node into place the first time it enters the viewport.
 * Respects prefers-reduced-motion.
 */
export const motionReveal: Action<HTMLElement, MotionRevealOptions | undefined> = (
	node,
	params
) => {
	if (params?.enabled === false) return {};

	const delay = (params?.delay ?? 0) / 1000;
	const y = params?.y ?? 12;

	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	if (reduce) return {};

	node.style.opacity = '0';

	const stop = inView(node, () => {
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
