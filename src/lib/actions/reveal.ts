import type { Action } from 'svelte/action';

/**
 * Reveal-on-scroll action. Adds the `reveal` class (hidden) then toggles
 * `is-visible` when the element enters the viewport. Optional `delay` (ms)
 * staggers transitions. Respects prefers-reduced-motion via CSS.
 */
export const reveal: Action<HTMLElement, { delay?: number } | undefined> = (node, params) => {
	const delay = params?.delay ?? 0;
	node.classList.add('reveal');
	if (delay) node.style.transitionDelay = `${delay}ms`;

	if (typeof IntersectionObserver === 'undefined') {
		node.classList.add('is-visible');
		return {};
	}

	const io = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (entry.isIntersecting) {
					node.classList.add('is-visible');
					io.unobserve(node);
				}
			}
		},
		{ threshold: 0.15, rootMargin: '0px 0px -10% 0px' }
	);
	io.observe(node);

	return {
		destroy() {
			io.disconnect();
		}
	};
};
