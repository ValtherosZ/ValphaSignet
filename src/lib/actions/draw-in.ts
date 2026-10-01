import type { Action } from 'svelte/action';
import { inView } from 'motion';

/**
 * SVG stroke-draw on viewport entry (landing motion pass).
 *
 * Normalizes the path with `pathLength="1"` so the classic
 * dasharray/dashoffset trick works without measuring real path lengths.
 * After the draw transition ends the inline dash styles are cleared so
 * authored dash patterns (e.g. the benchmark's `4 3`) render again.
 *
 * Reduced-motion: draws instantly, no transition.
 */
export const drawIn: Action<SVGPathElement, { delay?: number; duration?: number } | undefined> = (
	node,
	initial
) => {
	let opts = initial ?? {};
	node.setAttribute('pathLength', '1');
	node.style.strokeDasharray = '1';
	node.style.strokeDashoffset = '1';

	const reduced =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	const finish = () => {
		node.style.transition = '';
		node.style.strokeDasharray = '';
		node.style.strokeDashoffset = '';
	};

	if (reduced) {
		node.style.strokeDasharray = '';
		node.style.strokeDashoffset = '';
		return {};
	}

	let done = false;
	const onEnd = (ev: TransitionEvent) => {
		if (ev.propertyName !== 'stroke-dashoffset' || done) return;
		done = true;
		finish();
	};
	node.addEventListener('transitionend', onEnd);

	const stop = inView(
		node,
		() => {
			node.style.transition = `stroke-dashoffset ${opts.duration ?? 900}ms cubic-bezier(0.22,1,0.36,1) ${opts.delay ?? 0}ms`;
			node.style.strokeDashoffset = '0';
		},
		{ amount: 0.35 }
	);

	return {
		update(next) {
			opts = next ?? {};
		},
		destroy() {
			node.removeEventListener('transitionend', onEnd);
			stop();
		}
	};
};

/**
 * Group reveal: adds `.drawn` to the (HTML) wrapper on viewport entry so
 * scoped CSS can stage children (allocation widths, annotation fades) with
 * per-child transition delays. Reduced-motion: class applied immediately.
 */
export const groupDraw: Action<HTMLElement, { delay?: number } | undefined> = (node, initial) => {
	let opts = initial ?? {};
	const reduced =
		typeof window !== 'undefined' &&
		window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	if (reduced) {
		node.classList.add('drawn');
		return {};
	}

	const stop = inView(
		node,
		() => {
			setTimeout(() => node.classList.add('drawn'), opts.delay ?? 0);
		},
		{ amount: 0.3 }
	);

	return {
		update(next) {
			opts = next ?? {};
		},
		destroy() {
			stop();
		}
	};
};
