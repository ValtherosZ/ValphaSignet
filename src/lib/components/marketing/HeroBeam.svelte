<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * Hero "concept beam" — the Magic UI AnimatedBeam pattern, vanilla port
	 * (2026-10-20 design decision). Market + AI insight stream INTO the
	 * ValphaSignet hub; alerts stream OUT to every channel — the whole product
	 * in one glance.
	 *
	 * Nodes render in SSR (static, no JS dependency); beams are built
	 * client-side in onMount by measuring the real node centers — quadratic
	 * base paths + traveling glow segments (SMIL stroke-dashoffset), the same
	 * mechanics as registry/magicui animated-beam. Brand colors are hardcoded
	 * by design (channel identity); surfaces/borders/shadows ride the
	 * `--ls-*` tokens so dark mode just works. Reduced motion: CSS strips the
	 * travelers and the hub pulse, paths stay as a static diagram.
	 */
	let stage: HTMLDivElement;
	let beams: SVGSVGElement;

	const NS = 'http://www.w3.org/2000/svg';

	interface Pair {
		from: string;
		to: string;
		/** Vertical bend toward the hub's axis (px, signed). */
		curve: number;
		/** Traveler start delay (s) — staggered so the web breathes. */
		delay: number;
		dur: number;
		color: string;
	}

	const PAIRS: Pair[] = [
		{ from: 'hb-market', to: 'hb-vs', curve: -60, delay: 0.0, dur: 2.2, color: '#0d9488' }, // market in
		{ from: 'hb-ai', to: 'hb-vs', curve: 60, delay: 0.8, dur: 2.2, color: '#7c3aed' }, // AI in
		{ from: 'hb-vs', to: 'hb-line', curve: -55, delay: 0.4, dur: 2.0, color: '#06C755' }, // out
		{ from: 'hb-vs', to: 'hb-tg', curve: 55, delay: 1.0, dur: 2.0, color: '#229ED9' }, // out
		{ from: 'hb-vs', to: 'hb-email', curve: -55, delay: 1.4, dur: 2.0, color: '#94a3b8' }, // out
		{ from: 'hb-vs', to: 'hb-bell', curve: 55, delay: 1.8, dur: 2.0, color: '#d97706' } // out
	];

	function centerOf(id: string): { x: number; y: number } {
		const r = document.getElementById(id)!.getBoundingClientRect();
		const s = stage.getBoundingClientRect();
		return { x: r.left + r.width / 2 - s.left, y: r.top + r.height / 2 - s.top };
	}

	function build(): void {
		beams.innerHTML = '';
		beams.setAttribute('viewBox', `0 0 ${stage.clientWidth} ${stage.clientHeight}`);

		for (const p of PAIRS) {
			const a = centerOf(p.from);
			const b = centerOf(p.to);
			const mx = (a.x + b.x) / 2;
			const my = (a.y + b.y) / 2 + p.curve;
			const d = `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;

			// Faint static path — reads as a diagram even without motion.
			const base = document.createElementNS(NS, 'path');
			base.setAttribute('d', d);
			base.setAttribute('fill', 'none');
			base.setAttribute('stroke', p.color);
			base.setAttribute('stroke-opacity', '0.16');
			base.setAttribute('stroke-width', '1.5');
			beams.appendChild(base);

			// Traveling glow segment.
			const trav = document.createElementNS(NS, 'path');
			trav.setAttribute('d', d);
			trav.setAttribute('fill', 'none');
			trav.setAttribute('stroke', p.color);
			trav.setAttribute('stroke-width', '2.5');
			trav.setAttribute('stroke-linecap', 'round');
			trav.setAttribute('pathLength', '100');
			trav.setAttribute('stroke-dasharray', '16 84');
			trav.setAttribute('class', 'hb-trav');
			beams.appendChild(trav);

			const anim = document.createElementNS(NS, 'animate');
			anim.setAttribute('attributeName', 'stroke-dashoffset');
			anim.setAttribute('values', '100;0');
			anim.setAttribute('dur', `${p.dur}s`);
			anim.setAttribute('begin', `${p.delay}s`);
			anim.setAttribute('repeatCount', 'indefinite');
			anim.setAttribute('calcMode', 'spline');
			anim.setAttribute('keySplines', '0.4 0 0.2 1');
			trav.appendChild(anim);
		}
	}

	onMount(() => {
		let destroyed = false;
		build();
		// Node positions move when web fonts swap in or late assets load, without
		// the stage itself resizing — redraw once those settle.
		const rebuild = () => {
			if (!destroyed) build();
		};
		void document.fonts?.ready.then(rebuild);
		window.addEventListener('load', rebuild);
		let t: ReturnType<typeof setTimeout>;
		const ro = new ResizeObserver(() => {
			clearTimeout(t);
			t = setTimeout(build, 120);
		});
		ro.observe(stage);
		return () => {
			destroyed = true;
			window.removeEventListener('load', rebuild);
			clearTimeout(t);
			ro.disconnect();
		};
	});
</script>

<div class="stage" bind:this={stage}>
	<svg class="beams" bind:this={beams} aria-hidden="true"></svg>

	<div class="grid">
		<div class="row">
			<div class="node" id="hb-market">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
					<path d="M8 3v2M8 19v2M3 8h2M19 8h2" />
					<rect x="5" y="8" width="6" height="8" rx="1" fill="#0d9488" stroke="none" />
					<path d="M15 9l2-2 2 2M17 7v10M15 17h4" stroke="#0d9488" />
				</svg>
				<span class="lbl">Market</span>
			</div>
			<div class="node" id="hb-ai">
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="#7c3aed"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
					<path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" fill="#7c3aed" stroke="none" />
				</svg>
				<span class="lbl">AI insight</span>
			</div>
		</div>

		<div class="row mid">
			<div class="node" id="hb-line">
				<svg viewBox="0 0 20 20">
					<rect x="1" y="1" width="18" height="18" rx="5" fill="#06C755" />
					<text
						x="10"
						y="13.4"
						text-anchor="middle"
						font-family="Arial, sans-serif"
						font-size="6.4"
						font-weight="700"
						fill="#fff"
						letter-spacing="0.2"
					>
						LINE
					</text>
				</svg>
				<span class="lbl">LINE</span>
			</div>
			<div class="node center" id="hb-vs">
				<img src="/logo-square.png" alt="ValphaSignet" />
			</div>
			<div class="node" id="hb-tg">
				<svg viewBox="0 0 24 24">
					<circle cx="12" cy="12" r="11" fill="#229ED9" />
					<path
						fill="#fff"
						d="M5.4 11.7l12.1-4.7c.56-.2 1.05.14 .87 1.03l-2.06 9.7c-.15.68-.56.85-1.13.53l-3.1-2.3-1.5 1.45c-.17.17-.3.3-.61.3l.22-3.16 5.75-5.2c.25-.22-.06-.34-.39-.12l-7.1 4.48-3.06-.96c-.66-.21-.68-.66.14-.98z"
					/>
				</svg>
				<span class="lbl">Telegram</span>
			</div>
		</div>

		<div class="row">
			<div class="node" id="hb-email">
				<svg viewBox="0 0 24 24">
					<rect x="1.5" y="1.5" width="21" height="21" rx="5" fill="#94a3b8" />
					<path
						fill="#fff"
						d="M5 8.2v7.6c0 .66.54 1.2 1.2 1.2h10.6c.66 0 1.2-.54 1.2-1.2V8.2l-6.5 4.1-6.5-4.1z"
					/>
					<path
						fill="#fff"
						d="M5.2 7l6.3 4c.3.19.68.19.98 0l6.3-4c-.14-.5-.6-.86-1.14-.86H6.34c-.54 0-1 .36-1.14.86z"
					/>
				</svg>
				<span class="lbl">Email</span>
			</div>
			<div class="node" id="hb-bell">
				<svg
					viewBox="0 0 24 24"
					fill="none"
					stroke="#b45309"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
					<path d="M13.7 21a2 2 0 01-3.4 0" />
				</svg>
				<span class="lbl">In-app</span>
			</div>
		</div>
	</div>
</div>

<style>
	.stage {
		position: relative;
		width: 100%;
		height: 380px;
		display: flex;
		align-items: center;
		justify-content: center;
		overflow: hidden;
	}
	.beams {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.grid {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		justify-content: space-between;
		gap: 44px;
		width: 100%;
		max-width: 460px;
		height: 300px;
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.row.mid {
		padding: 0 8px;
	}

	.node {
		position: relative;
		z-index: 10;
		flex: none;
		width: 52px;
		height: 52px;
		border-radius: 999px;
		background: var(--ls-surface-card-strong);
		border: 2px solid var(--ls-border-subtle);
		display: grid;
		place-items: center;
		box-shadow: var(--ls-shadow-mock);
		transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
	}
	.node:hover {
		transform: scale(1.08);
	}
	.node :global(svg),
	.node img {
		width: 26px;
		height: 26px;
		object-fit: contain;
	}
	.node.center {
		width: 74px;
		height: 74px;
		border-color: color-mix(in oklch, var(--ls-brand-primary) 35%, transparent);
	}
	.node.center img {
		width: 44px;
		height: 44px;
	}
	.node.center::after {
		content: '';
		position: absolute;
		inset: -8px;
		border-radius: 999px;
		border: 1.5px solid color-mix(in oklch, var(--ls-brand-primary) 30%, transparent);
		animation: hub-pulse 2.6s ease-out infinite;
	}
	@keyframes hub-pulse {
		0% {
			transform: scale(0.92);
			opacity: 0.9;
		}
		100% {
			transform: scale(1.28);
			opacity: 0;
		}
	}
	.node .lbl {
		position: absolute;
		top: calc(100% + 6px);
		left: 50%;
		transform: translateX(-50%);
		font-size: 10px;
		font-weight: 600;
		color: var(--ls-content-muted);
		white-space: nowrap;
		letter-spacing: 0.02em;
	}

	/* Small screens: tighter web, smaller nodes */
	@media (max-width: 640px) {
		.stage {
			height: 300px;
		}
		.grid {
			max-width: 320px;
			height: 240px;
			gap: 28px;
		}
		.node {
			width: 44px;
			height: 44px;
		}
		.node :global(svg),
		.node img {
			width: 22px;
			height: 22px;
		}
		.node.center {
			width: 62px;
			height: 62px;
		}
		.node.center img {
			width: 36px;
			height: 36px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.node.center::after {
			animation: none;
			opacity: 0.4;
		}
		.beams :global(.hb-trav) {
			display: none;
		}
	}
</style>
