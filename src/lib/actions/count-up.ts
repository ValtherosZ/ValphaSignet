import type { Action } from 'svelte/action';

export interface CountUpOptions {
	/** Target value to animate towards. */
	value: number;
	/** Animation duration in seconds (default 1.2). */
	duration?: number;
	/** Formats the interpolated value for display. */
	format?: (v: number) => string;
	/** Disable animation and set the value instantly (default false). */
	enabled?: boolean;
}

const prefersReducedMotion = () =>
	typeof window !== 'undefined' &&
	window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Animates the node's text content from its current value to `options.value`
 * with a cubic ease-out curve. Re-runs whenever `value` changes (e.g. when the
 * underlying metric updates), resuming from the number currently shown.
 * Respects prefers-reduced-motion by rendering the final value instantly.
 */
export const countUp: Action<HTMLElement, CountUpOptions | undefined> = (node, initial) => {
	let opts = initial;
	let raf = 0;
	let current = 0;

	const format = (v: number) => (opts?.format ? opts.format(v) : v.toFixed(0));

	const render = (v: number) => {
		current = v;
		node.textContent = format(v);
	};

	const animateTo = (target: number) => {
		cancelAnimationFrame(raf);
		const duration = (opts?.duration ?? 1.2) * 1000;
		if (
			opts?.enabled === false ||
			prefersReducedMotion() ||
			duration <= 0 ||
			!Number.isFinite(target)
		) {
			render(target);
			return;
		}
		const from = current;
		const start = performance.now();
		const frame = (now: number) => {
			const t = Math.min(1, (now - start) / duration);
			const eased = 1 - Math.pow(1 - t, 3);
			render(from + (target - from) * eased);
			if (t < 1) raf = requestAnimationFrame(frame);
		};
		raf = requestAnimationFrame(frame);
	};

	render(0);
	animateTo(opts?.value ?? 0);

	return {
		update(next: CountUpOptions | undefined) {
			opts = next;
			animateTo(opts?.value ?? 0);
		},
		destroy() {
			cancelAnimationFrame(raf);
		}
	};
};
