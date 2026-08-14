<script lang="ts">
	/**
	 * Decorative skeleton-loading background. Pure 2D canvas: rounded
	 * placeholder bars drifting upward with a shimmer sweep — occasionally
	 * accented in the brand palette. No deps, no live data. Pauses when the
	 * tab is hidden and renders a single static frame under
	 * prefers-reduced-motion.
	 */
	let canvas: HTMLCanvasElement;

	$effect(() => {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;

		const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		let w = window.innerWidth;
		let h = window.innerHeight;
		let t = 0;
		let raf = 0;

		const accents = ['#14b8a6', '#2dd4bf', '#FFAA00', '#fbbf24'];

		interface SkellyBar {
			x: number;
			y: number;
			width: number;
			height: number;
			accent: string | null;
			vy: number;
			life: number;
			max: number;
			phase: number;
		}
		let bars: SkellyBar[] = [];

		const spawn = () => {
			const accent = Math.random() < 0.2 ? accents[Math.floor(Math.random() * accents.length)] : null;
			const width = 40 + Math.random() * 100;
			bars.push({
				x: Math.random() * (w - width),
				y: h + 30,
				width,
				height: 8 + Math.random() * 6,
				accent,
				vy: -(0.15 + Math.random() * 0.45),
				life: 0,
				max: 420 + Math.random() * 420,
				phase: Math.random() * Math.PI * 2
			});
		};

		const resize = () => {
			w = window.innerWidth;
			h = window.innerHeight;
			canvas.width = Math.floor(w * dpr);
			canvas.height = Math.floor(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
					ctx.fillStyle = 'rgba(0,0,0,0.05)';
				}
				ctx.beginPath();
				ctx.roundRect(b.x, b.y, b.width, b.height, r);
				ctx.fill();

				// Shimmer sweep — a soft highlight band travelling across the bar
				const sweep = ((t * 0.006 + b.phase) % 1.4) - 0.2; // 0→1 loop with rest
				const sx = b.x + sweep * b.width;
				const grad = ctx.createLinearGradient(sx - b.height * 2, 0, sx + b.height * 2, 0);
				const hi = b.accent ?? 'rgba(255,255,255,0.9)';
				grad.addColorStop(0, 'rgba(0,0,0,0)');
				grad.addColorStop(0.5, hi);
				grad.addColorStop(1, 'rgba(0,0,0,0)');
				ctx.globalAlpha = alpha * (b.accent ? 0.35 : 0.25);
				ctx.fillStyle = grad;
				ctx.beginPath();
				ctx.roundRect(b.x, b.y, b.width, b.height, r);
				ctx.fill();
				ctx.restore();
			}
		};

		const frame = () => {
			t += 1;
			ctx.clearRect(0, 0, w, h);
			if (Math.random() > 0.7 && bars.length < 36) spawn();
			for (const b of bars) {
				b.y += b.vy;
				b.life += 1;
			}
			bars = bars.filter((b) => b.life < b.max && b.y > -40);
			drawBars();
			raf = requestAnimationFrame(frame);
		};

		const onVisibility = () => {
			cancelAnimationFrame(raf);
			if (!document.hidden && !reduce) raf = requestAnimationFrame(frame);
		};

		resize();
		if (reduce) {
			// Static frame: a handful of bars at rest, no shimmer.
			for (let i = 0; i < 14; i++) {
				const accent = Math.random() < 0.2 ? accents[i % accents.length] : null;
				const width = 40 + Math.random() * 100;
				bars.push({
					x: Math.random() * (w - width),
					y: Math.random() * h,
					width,
					height: 8 + Math.random() * 6,
					accent,
					vy: 0,
					life: 200,
					max: 600,
					phase: Math.random() * Math.PI * 2
				});
			}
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
