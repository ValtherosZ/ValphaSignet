<script lang="ts">
	/**
	 * Decorative trading-data-viz background. Pure 2D canvas: drifting grid,
	 * flowing "price" line series in the brand palette, and floating
	 * candlestick particles. No deps, no live data. Pauses when the tab is
	 * hidden and renders a single static frame under prefers-reduced-motion.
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

		const colors = ['#14b8a6', '#2dd4bf', '#f97316', '#fbbf24'];
		const series = colors.map((color, i) => ({
			color,
			amp: 36 + i * 16,
			freq: 0.0024 + i * 0.0007,
			phase: i * 1.7,
			speed: 0.5 + i * 0.22
		}));

		interface Candle {
			x: number;
			y: number;
			size: number;
			up: boolean;
			vy: number;
			life: number;
			max: number;
		}
		let candles: Candle[] = [];

		const spawn = () => {
			const up = Math.random() > 0.45;
			candles.push({
				x: Math.random() * w,
				y: h + 20,
				size: 3 + Math.random() * 5,
				up,
				vy: -(0.15 + Math.random() * 0.45),
				life: 0,
				max: 420 + Math.random() * 420
			});
		};

		const resize = () => {
			w = window.innerWidth;
			h = window.innerHeight;
			canvas.width = Math.floor(w * dpr);
			canvas.height = Math.floor(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};

		const drawGrid = () => {
			ctx.save();
			ctx.strokeStyle = 'rgba(255,255,255,0.028)';
			ctx.lineWidth = 1;
			const gap = 64;
			const offset = (t * 0.15) % gap;
			for (let x = -gap + offset; x < w; x += gap) {
				ctx.beginPath();
				ctx.moveTo(x, 0);
				ctx.lineTo(x, h);
				ctx.stroke();
			}
			for (let y = 0; y < h; y += gap) {
				ctx.beginPath();
				ctx.moveTo(0, y);
				ctx.lineTo(w, y);
				ctx.stroke();
			}
			ctx.restore();
		};

		const drawSeries = () => {
			for (const s of series) {
				ctx.save();
				ctx.lineWidth = 2;
				ctx.strokeStyle = s.color;
				ctx.shadowColor = s.color;
				ctx.shadowBlur = 16;
				ctx.globalAlpha = 0.55;
				ctx.beginPath();
				for (let x = 0; x <= w; x += 8) {
					const y =
						h / 2 +
						Math.sin(x * s.freq + t * s.speed * 0.01 + s.phase) * s.amp +
						Math.sin(x * s.freq * 2.3 + t * s.speed * 0.008) * (s.amp * 0.3);
					if (x === 0) ctx.moveTo(x, y);
					else ctx.lineTo(x, y);
				}
				ctx.stroke();
				ctx.restore();
			}
		};

		const drawCandles = () => {
			for (const c of candles) {
				const a = Math.sin((c.life / c.max) * Math.PI) * 0.8;
				ctx.save();
				ctx.globalAlpha = Math.max(a, 0);
				ctx.fillStyle = c.up ? '#10b981' : '#ef4444';
				ctx.shadowColor = c.up ? '#10b981' : '#ef4444';
				ctx.shadowBlur = 8;
				const bw = c.size;
				const bh = c.size * 2.2;
				ctx.fillRect(c.x - bw / 2, c.y - bh / 2, bw, bh);
				ctx.fillRect(c.x - 0.5, c.y - bh, 1, bh * 2);
				ctx.restore();
			}
		};

		const frame = () => {
			t += 1;
			ctx.clearRect(0, 0, w, h);
			drawGrid();
			drawSeries();
			if (Math.random() > 0.7 && candles.length < 36) spawn();
			for (const c of candles) {
				c.y += c.vy;
				c.life += 1;
			}
			candles = candles.filter((c) => c.life < c.max && c.y > -40);
			drawCandles();
			raf = requestAnimationFrame(frame);
		};

		const onVisibility = () => {
			cancelAnimationFrame(raf);
			if (!document.hidden && !reduce) raf = requestAnimationFrame(frame);
		};

		resize();
		if (reduce) {
			ctx.clearRect(0, 0, w, h);
			drawGrid();
			drawSeries();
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
