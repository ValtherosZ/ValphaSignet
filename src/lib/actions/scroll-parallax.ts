import type { Action } from 'svelte/action';
import { scroll, animate } from 'motion';

/**
 * Subtle parallax — element drifts vertically as the user scrolls.
 * Uses motion's `scroll` for smooth, frame-perfect tracking.
 */
export const scrollParallax: Action<HTMLElement, number | undefined> = (node, speed = 0.15) => {
	const reduce =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	if (reduce) return {};

	const onScroll = () => {
		const rect = node.getBoundingClientRect();
		const offset = rect.top + rect.height / 2 - window.innerHeight / 2;
		node.style.transform = `translateY(${-offset * (speed as number)}px)`;
	};

	onScroll();
	window.addEventListener('scroll', onScroll, { passive: true });

	return {
		destroy() {
			window.removeEventListener('scroll', onScroll);
		}
	};
};
