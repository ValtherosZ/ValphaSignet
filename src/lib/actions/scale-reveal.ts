import type { Action } from 'svelte/action';
import { inView, animate } from 'motion';

export interface ScaleRevealOptions {
	delay?: number;
	scale?: number;
}

/**
 * Scale-in + fade reveal on scroll enter. Spring-like feel.
 */
export const scaleReveal: Action<HTMLElement, ScaleRevealOptions | undefined> = (
	node,
	params
) => {
	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	if (reduce) return {};

	const delay = (params?.delay ?? 0) / 1000;
	const scaleStart = params?.scale ?? 0.92;

	node.style.opacity = '0';
	node.style.transform = `scale(${scaleStart})`;

	const stop = inView(node, () => {
		// @ts-expect-error — scale/opacity are valid at runtime but not in CSSStyleDeclarationWithTransform types
		animate(
			node,
			{ opacity: [0, 1], scale: [scaleStart, 1] },
			{ duration: 0.5, delay, easing: [0.22, 1, 0.36, 1] }
		);
	});

	return {
		destroy() {
			stop?.();
		}
	};
};
