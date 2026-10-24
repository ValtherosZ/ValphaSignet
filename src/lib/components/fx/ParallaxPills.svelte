<script module lang="ts">
	export interface ParallaxPillItem {
		label: string;
		/** Any CSS color — the pill's background. */
		background: string;
		/** Any CSS color — the label's color. */
		color: string;
		/** Left edge, % of container width. */
		x: number;
		/** Top edge, % of container height. */
		y: number;
		/** Width, % of container width. */
		width: number;
		/** Resting tilt in degrees. */
		rotate?: number;
		/** Per-pill parallax multiplier (default 1). */
		parallax?: number;
	}

	export interface ParallaxPillDecor {
		background: string;
		x: number;
		y: number;
		width: number;
		rotate?: number;
		parallax?: number;
	}
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { inView } from 'motion';

	/**
	 * Original Svelte 5 implementation of the "Parallax Pills" concept
	 * (bouncy labeled pills that drift along with the cursor), following the
	 * publicly documented behaviour and prop surface of the React Bits Pro
	 * component. Springs are integrated locally (semi-implicit Euler) so the
	 * only dependency is the `motion` inView helper already used across the app.
	 */

	interface Props {
		pills?: ParallaxPillItem[];
		backgroundPills?: ParallaxPillDecor[];
		width?: string | number;
		height?: string | number;
		class?: string;
		pillRadius?: number;
		pillHeight?: number;
		fontSize?: number;
		fontWeight?: number | string;
		/** Max cursor parallax displacement in px. */
		parallaxStrength?: number;
		disableParallax?: boolean;
		disableEmptyPills?: boolean;
		disableEntry?: boolean;
		/** Seconds between pill entry animations. */
		entryStagger?: number;
		entryStiffness?: number;
		entryDamping?: number;
		/** Entry drop distance as a % of pillHeight. */
		entryDistance?: number;
		/** Probability a pill enters with a hinge tilt. */
		hingeChance?: number;
		/** Magnitude of the hinge tilt in degrees. */
		hingeAngle?: number;
		parallaxStiffness?: number;
		parallaxDamping?: number;
	}

	let {
		pills = [],
		backgroundPills = [],
		width = '100%',
		height = 480,
		class: klass = '',
		pillRadius = 18,
		pillHeight = 64,
		fontSize = 18,
		fontWeight = 500,
		parallaxStrength = 24,
		disableParallax = false,
		disableEmptyPills = true,
		disableEntry = false,
		entryStagger = 0.08,
		entryStiffness = 140,
		entryDamping = 11,
		entryDistance = 220,
		hingeChance = 0.5,
		hingeAngle = 18,
		parallaxStiffness = 60,
		parallaxDamping = 18
	}: Props = $props();

	let container: HTMLDivElement;
	let pillEls: HTMLDivElement[] = [];
	let decorEls: HTMLDivElement[] = [];

	const decor = $derived(disableEmptyPills ? [] : backgroundPills);

	onMount(() => {
		const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		if (reduce) return;

		// --- one spring state node per rendered pill (labels + decor) ---
		interface Node {
			el: HTMLElement;
			baseRotate: number;
			mult: number;
			// parallax spring
			px: number;
			py: number;
			pvx: number;
			pvy: number;
			// entry spring (y + rotation)
			ey: number;
			evy: number;
			er: number;
			evr: number;
			eyStart: number;
			erStart: number;
			originSide: 'left' | 'right';
			delay: number;
			started: boolean;
			visible: boolean;
		}

		const nodes: Node[] = [];
		const make = (
			el: HTMLElement,
			baseRotate: number,
			mult: number,
			index: number
		): Node => {
			const hinge = Math.random() < hingeChance;
			const sign = Math.random() < 0.5 ? -1 : 1;
			// Springs start settled when the entry animation is disabled.
			const drop = disableEntry ? 0 : (entryDistance / 100) * pillHeight;
			const tilt = disableEntry ? 0 : hinge ? sign * hingeAngle : 0;
			return {
				el,
				baseRotate,
				mult,
				px: 0,
				py: 0,
				pvx: 0,
				pvy: 0,
				ey: drop,
				evy: 0,
				er: tilt,
				evr: 0,
				eyStart: Math.max(1, drop),
				erStart: tilt,
				originSide: sign > 0 ? 'left' : 'right',
				delay: index * entryStagger * 1000,
				started: false,
				visible: true
			};
		};

		pillEls.forEach((el, i) => nodes.push(make(el, pills[i]?.rotate ?? 0, pills[i]?.parallax ?? 1, i)));
		decorEls.forEach((el, i) =>
			nodes.push(make(el, decor[i]?.rotate ?? 0, (decor[i]?.parallax ?? 1) * 0.45, i))
		);

		// --- parallax target from the cursor, relative to the container ---
		let tx = 0;
		let ty = 0;
		const onPointer = (e: PointerEvent) => {
			const r = container.getBoundingClientRect();
			if (r.width === 0 || r.height === 0) return;
			tx = Math.max(-1, Math.min(1, ((e.clientX - (r.left + r.width / 2)) / r.width) * 2));
			ty = Math.max(-1, Math.min(1, ((e.clientY - (r.top + r.height / 2)) / r.height) * 2));
		};
		if (!disableParallax) window.addEventListener('pointermove', onPointer, { passive: true });

		// Hide pills at their entry start position until the section enters view
		// (only when the entry animation will actually run).
		if (!disableEntry) {
			for (const n of nodes) {
				n.el.style.opacity = '0';
				n.el.style.transformOrigin = `${n.originSide} center`;
				n.el.style.transform = `translate3d(0px, ${-n.ey}px, 0) rotate(${n.baseRotate + n.er}deg)`;
			}
		}

		let raf = 0;
		let entered = disableEntry; // no entry phase -> springs start settled
		let t0 = 0;

		const apply = (n: Node, now: number) => {
			if (!n.started) {
				if (now >= n.delay) {
					n.started = true;
				} else {
					return; // still waiting for its stagger slot
				}
			}
			const settle = Math.max(0, 1 - Math.abs(n.ey) / Math.max(1, n.eyStart));
			n.el.style.opacity = disableEntry ? '' : `${Math.min(1, settle * 1.6)}`;
			n.el.style.transform = `translate3d(${n.px.toFixed(2)}px, ${(n.py - n.ey).toFixed(2)}px, 0) rotate(${(n.baseRotate + n.er).toFixed(2)}deg)`;
		};

		const step = (now: number) => {
			if (!t0) t0 = now;
			const dt = Math.min(0.032, (now - (t0 || now)) / 1000 || 0.016);
			t0 = now;
			const elapsed = entered ? now - tEnter : 0;

			for (const n of nodes) {
				// parallax spring toward the cursor target
				const gx = tx * parallaxStrength * n.mult;
				const gy = ty * parallaxStrength * n.mult;
				n.pvx += (-parallaxStiffness * (n.px - gx) - parallaxDamping * n.pvx) * dt;
				n.pvy += (-parallaxStiffness * (n.py - gy) - parallaxDamping * n.pvy) * dt;
				n.px += n.pvx * dt;
				n.py += n.pvy * dt;

				if (entered && n.visible) {
					// entry springs toward rest
					n.evy += (-entryStiffness * n.ey - entryDamping * n.evy) * dt;
					n.ey += n.evy * dt;
					if (Math.abs(n.ey) < 0.1 && Math.abs(n.evy) < 1) {
						n.ey = 0;
						n.evy = 0;
					}
					n.evr += (-entryStiffness * n.er - entryDamping * n.evr) * dt;
					n.er += n.evr * dt;
					if (Math.abs(n.er) < 0.1 && Math.abs(n.evr) < 1) {
						n.er = 0;
						n.evr = 0;
					}
					apply(n, elapsed);
				} else {
					apply(n, Number.MAX_SAFE_INTEGER); // resting state, parallax only
				}
			}
			raf = requestAnimationFrame(step);
		};

		let tEnter = 0;
		const start = () => {
			if (!raf) {
				t0 = 0;
				raf = requestAnimationFrame(step);
			}
		};
		const stopInView = inView(container, () => {
			if (!entered) {
				entered = true;
				tEnter = performance.now();
			}
			start();
			// Called when the element leaves the viewport (returning this
			// keeps the observer alive for re-entries).
			return () => {
				if (raf) {
					cancelAnimationFrame(raf);
					raf = 0;
				}
			};
		});

		// Entry disabled: springs start settled, only parallax runs.
		if (disableEntry) {
			entered = true;
			start();
		}

		return () => {
			window.removeEventListener('pointermove', onPointer);
			cancelAnimationFrame(raf);
			stopInView?.();
		};
	});
</script>

<div bind:this={container} class="parallax-pills {klass}" style="width: {width}; height: {height}">
	{#each decor as p, i (i)}
		<div
			bind:this={decorEls[i]}
			class="pill"
			style="left: {p.x}%; top: {p.y}%; width: {p.width}%; height: {pillHeight}px;
				border-radius: {pillRadius}px; background: {p.background}; transform: rotate({p.rotate ?? 0}deg);"
			aria-hidden="true"
		></div>
	{/each}
	{#each pills as p, i (i)}
		<div
			bind:this={pillEls[i]}
			class="pill labeled"
			style="left: {p.x}%; top: {p.y}%; width: {p.width}%; height: {pillHeight}px;
				border-radius: {pillRadius}px; background: {p.background}; color: {p.color};
				font-size: {fontSize}px; font-weight: {fontWeight}; transform: rotate({p.rotate ?? 0}deg);"
		>
			{p.label}
		</div>
	{/each}
</div>

<style>
	.parallax-pills {
		position: relative;
	}

	.pill {
		position: absolute;
		display: flex;
		align-items: center;
		justify-content: center;
		white-space: nowrap;
		will-change: transform;
	}

	.labeled {
		overflow: hidden;
		text-overflow: ellipsis;
		padding-inline: 1rem;
	}
</style>
