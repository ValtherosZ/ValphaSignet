<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * Original Svelte 5 canvas background: streams of fine dashes flowing
	 * toward the horizontal centre of the section (the "centre flow"), faster
	 * and denser near the middle, gently bending around the pointer. Stroke
	 * colour inherits from the cascade so it follows the light/dark landing
	 * theme automatically.
	 */
	interface Props {
		class?: string;
		/** Particle count scale (1 = one per ~14px of width). */
		density?: number;
		/** Flow speed multiplier. */
		speed?: number;
		/** Stroke alpha multiplier. */
		opacity?: number;
		/** Bend the flow around the pointer. */
		interactive?: boolean;
	}

	let {
		class: klass = '',
		density = 1,
		speed = 1,
		opacity = 0.5,
		interactive = true
	}: Props = $props();

	let canvas: HTMLCanvasElement;

	onMount(() => {
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const cssColor = getComputedStyle(canvas).color || 'rgb(255 255 255)';

		let w = 0;
		let h = 0;
		let running = false;
		let raf = 0;

		const pointer = { x: -1e4, y: -1e4 };
		const onPointer = (e: PointerEvent) => {
			const r = canvas.getBoundingClientRect();
			pointer.x = e.clientX - r.left;
			pointer.y = e.clientY - r.top;
		};
		const onLeave = () => {
			pointer.x = -1e4;
			pointer.y = -1e4;
		};
		if (interactive) {
			window.addEventListener('pointermove', onPointer, { passive: true });
			window.addEventListener('pointerleave', onLeave);
		}

		interface P {
			x: number;
			/** rest line (fraction of height, biased toward the centre) */
			ry: number;
			len: number;
			alpha: number;
			wob: number;
			phase: number;
		}
		let particles: P[] = [];

		const spawn = () => {
			const n = Math.max(24, Math.round((w / 14) * density));
			particles = Array.from({ length: n }, () => {
				// sum of 3 uniforms ~ gaussian, biased toward the vertical centre
				const g = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
				return {
					x: Math.random() * w,
					ry: 0.5 + g * 0.46,
					len: 14 + Math.random() * 26,
					alpha: 0.25 + Math.random() * 0.75,
					wob: 6 + Math.random() * 14,
					phase: Math.random() * Math.PI * 2
				};
			});
		};

		const resize = () => {
			const dpr = Math.min(2, window.devicePixelRatio || 1);
			w = canvas.clientWidth;
			h = canvas.clientHeight;
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			spawn();
		};
		resize();
		const ro = new ResizeObserver(resize);
		ro.observe(canvas);

		let t = 0;
		const frame = () => {
			t += 0.016;
			ctx.clearRect(0, 0, w, h);
			ctx.lineWidth = 1;
			ctx.lineCap = 'round';
			ctx.strokeStyle = cssColor;

			for (const p of particles) {
				// faster toward the horizontal centre — the flow "funnels"
				const centre = 1 - Math.abs(p.x / w - 0.5) * 2;
				p.x += (0.35 + centre * centre * 1.5) * speed * 1.6;
				if (p.x - p.len > w) p.x = -p.len;

				let y = p.ry * h + Math.sin(t * 0.7 + p.phase) * p.wob;

				// bend around the pointer
				const dx = p.x - pointer.x;
				const dy = y - pointer.y;
				const d2 = dx * dx + dy * dy;
				if (d2 < 16900) {
					const d = Math.sqrt(d2) || 1;
					const push = (1 - d / 130) * 26;
					y += (dy / d) * push;
				}

				const a = p.alpha * opacity * (0.35 + centre * 0.65);
				ctx.globalAlpha = Math.max(0, Math.min(1, a));
				ctx.beginPath();
				ctx.moveTo(p.x - p.len * (0.4 + centre * 0.6), y);
				ctx.lineTo(p.x, y);
				ctx.stroke();
			}
			ctx.globalAlpha = 1;
			raf = requestAnimationFrame(frame);
		};

		const start = () => {
			if (!running) {
				running = true;
				raf = requestAnimationFrame(frame);
			}
		};
		const stop = () => {
			running = false;
			cancelAnimationFrame(raf);
		};

		const io = new IntersectionObserver(
			(entries) => (entries[0]?.isIntersecting ? start() : stop()),
			{ threshold: 0 }
		);
		io.observe(canvas);

		const onVis = () => (document.hidden ? stop() : start());
		document.addEventListener('visibilitychange', onVis);

		return () => {
			stop();
			io.disconnect();
			ro.disconnect();
			document.removeEventListener('visibilitychange', onVis);
			if (interactive) {
				window.removeEventListener('pointermove', onPointer);
				window.removeEventListener('pointerleave', onLeave);
			}
		};
	});
</script>

<canvas bind:this={canvas} class="center-flow {klass}" aria-hidden="true"></canvas>

<style>
	.center-flow {
		display: block;
		width: 100%;
		height: 100%;
	}
</style>
