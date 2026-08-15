<script lang="ts">
	/**
	 * Decorative skeleton-loading background. Pure 2D canvas: rounded
	 * placeholder bars drifting upward with a shimmer sweep — occasionally
	 * accented in the brand palette. No deps, no live data.
	 *
	 * Density and speed scale with viewport area (mobile look preserved);
	 * motion is delta-time based so it feels identical at any refresh rate.
	 * Pauses when the tab is hidden and renders a single static frame under
	 * prefers-reduced-motion.
	 */
	let canvas: HTMLCanvasElement;

	$effect(() => {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		let w = window.innerWidth;
		let h = window.innerHeight;
		let t = 0;
		let raf = 0;

		// Big viewports: cap DPR at 1 — these soft blurred bars don't need
		// retina fill cost (4x pixels) and it keeps the RAF loop cheap.
		const dpr = Math.min(window.devicePixelRatio || 1, w * h > 1_500_000 ? 1 : 2);

		// Area-scaled population: mobile (~330k px) clamps to the original 36;
		// desktop gets up to 220 for the same perceived density.
		let cap = Math.min(220, Math.max(36, Math.round((w * h) / 9200)));

		const accents = ['#14b8a6', '#2dd4bf', '#FFAA00', '#fbbf24'];

		interface SkellyBar {
			x: number;
			y: number;
			width: number;
			height: number;
			accent: string | null;
			vy: number; // px per second
			life: number; // seconds elapsed
			max: number; // lifetime in seconds
			phase: number;
		}
		let bars: SkellyBar[] = [];

		const makeBar = (fromBottom: boolean): SkellyBar => {
			const accent = Math.random() < 0.2 ? accents[Math.floor(Math.random() * accents.length)] : null;
			const width = 40 + Math.random() * 100;
			// A bar crosses the viewport in roughly 20–45s regardless of height.
			const vy = -(h / 30) * (0.7 + Math.random() * 0.6);
			return {
				x: Math.random() * Math.max(w - width, 1),
				y: fromBottom ? h + 30 : Math.random() * h,
				width,
				height: 8 + Math.random() * 6,
				accent,
				vy,
				life: 0,
				max: 5 + Math.random() * 5,
				phase: Math.random() * Math.PI * 2
			};
		};

		/** Seed the whole viewport instantly — no blank/sparse first seconds. */
		const seed = () => {
			bars = [];
			for (let i = 0; i < cap; i++) {
				const b = makeBar(false);
				b.life = Math.random() * b.max * 0.8; // staggered fade envelopes
				bars.push(b);
			}
		};

		const resize = () => {
			w = window.innerWidth;
			h = window.innerHeight;
			cap = Math.min(220, Math.max(36, Math.round((w * h) / 9200)));
			canvas.width = Math.floor(w * dpr);
			canvas.height = Math.floor(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};

		/** roundRect with arcTo fallback for older Safari. */
		const rr = (x: number, y: number, rw: number, rh: number, r: number) => {
			ctx.beginPath();
			if (typeof ctx.roundRect === 'function') {
				ctx.roundRect(x, y, rw, rh, r);
			} else {
				ctx.moveTo(x + r, y);
				ctx.arcTo(x + rw, y, x + rw, y + rh, r);
				ctx.arcTo(x + rw, y + rh, x, y + rh, r);
				ctx.arcTo(x, y + rh, x, y, r);
				ctx.arcTo(x, y, x + rw, y, r);
				ctx.closePath();
			}
		};

		const drawBars = () => {
			for (const b of bars) {
				const a = Math.sin((b.life / b.max) * Math.PI) * 0.8;
				const alpha = Math.max(a, 0);
				const r = b.height / 2;

				// Base track
				ctx.save();
				ctx.globalAlpha = alpha;
				if (b.accent) {
					ctx.fillStyle = b.accent;
					ctx.globalAlpha = alpha * 0.12;
				} else {
					// Dark page: the resting track is a faint warm-white ghost.
					ctx.fillStyle = 'rgba(250,249,247,0.05)';
				}
				rr(b.x, b.y, b.width, b.height, r);
				ctx.fill();

				// Shimmer sweep — a soft highlight band travelling across the bar
				const sweep = ((t * 0.4 + b.phase) % 1.4) - 0.2; // 0→1 loop with rest
				const sx = b.x + sweep * b.width;
				const grad = ctx.createLinearGradient(sx - b.height * 2, 0, sx + b.height * 2, 0);
				const hi = b.accent ?? 'rgba(255,255,255,0.9)';
				grad.addColorStop(0, 'rgba(0,0,0,0)');
				grad.addColorStop(0.5, hi);
				grad.addColorStop(1, 'rgba(0,0,0,0)');
				ctx.globalAlpha = alpha * (b.accent ? 0.35 : 0.25);
				ctx.fillStyle = grad;
				rr(b.x, b.y, b.width, b.height, r);
				ctx.fill();
				ctx.restore();
			}
		};

		let last = performance.now();
		const frame = (now: number) => {
			const dt = Math.min((now - last) / 1000, 0.05); // clamp gaps (tab switches)
			last = now;
			t += dt;
			ctx.clearRect(0, 0, w, h);
			if (bars.length < cap) bars.push(makeBar(true)); // trickle replacements
			for (const b of bars) {
				b.y += b.vy * dt;
				b.life += dt;
			}
			bars = bars.filter((b) => b.life < b.max && b.y > -60);
			drawBars();
			raf = requestAnimationFrame(frame);
		};

		const onVisibility = () => {
			cancelAnimationFrame(raf);
			if (!document.hidden && !reduce) {
				last = performance.now();
				raf = requestAnimationFrame(frame);
			}
		};

		resize();
		seed();
		if (reduce) {
			// Static frame: bars at rest, no shimmer, drawn once.
			for (const b of bars) b.life = b.max * 0.5;
			ctx.clearRect(0, 0, w, h);
			drawBars();
		} else {
			raf = requestAnimationFrame(frame);
		}

		window.addEventListener('resize', resize);
		document.addEventListener('visibilitychange', onVisibility);

		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener('resize', resize);
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});
</script>

<canvas
	bind:this={canvas}
	class="pointer-events-none fixed inset-0 z-0 h-full w-full"
	aria-hidden="true"
></canvas>
