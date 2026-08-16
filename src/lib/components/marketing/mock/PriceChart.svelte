<script lang="ts">
	import { nvdaCandles, nvdaTarget } from '$lib/data/portfolio';

	let { class: className = '' }: { class?: string } = $props();

	/* Geometry. The SVG scales uniformly so its labels stay undistorted. */
	const W = 660;
	const H = 360;
	const PLOT_L = 4;
	const PLOT_R = 520;
	const PRICE_TOP = 20;
	const PRICE_BOT = 250;
	const VOL_TOP = 286;
	const VOL_BOT = 346;
	const LOW = 150;
	const HIGH = 180.5;

	const step = (PLOT_R - PLOT_L) / nvdaCandles.length;
	const body = step * 0.62;
	const maxVolume = Math.max(...nvdaCandles.map((d) => d.v));

	const cx = (i: number) => PLOT_L + step * (i + 0.5);
	const py = (price: number) =>
		PRICE_TOP + (PRICE_BOT - PRICE_TOP) * (1 - (price - LOW) / (HIGH - LOW));
	const vy = (volume: number) => VOL_BOT - (volume / maxVolume) * (VOL_BOT - VOL_TOP);

	const gridPrices = [175, 170, 165, 160, 155];

	/* 10-session moving average, drawn from the point it becomes defined. */
	const MA = 10;
	const maPoints = nvdaCandles
		.map((_, i) => {
			if (i < MA - 1) return null;
			const mean =
				nvdaCandles.slice(i - MA + 1, i + 1).reduce((sum, d) => sum + d.c, 0) / MA;
			return `${cx(i).toFixed(1)} ${py(mean).toFixed(1)}`;
		})
		.filter(Boolean) as string[];
	const maPath = `M${maPoints.join(' L')}`;

	const money = (n: number) =>
		n.toLocaleString('en-US', {
			minimumFractionDigits: 2,
			maximumFractionDigits: 2
		});
</script>

<!-- No panel, no border: the chart sits directly on the page and dissolves
     into it at the bottom, so the floating fragments are the only objects. -->
<figure class={className}>
	<figcaption class="flex items-baseline justify-between gap-4">
		<span class="label flex items-center gap-2">
			<!-- Live pulse: mirrors the in-app live-quote dot. -->
			<span class="relative flex h-1.5 w-1.5">
				<span
					class="absolute inline-flex h-full w-full animate-ping rounded-full"
					style="background: var(--ls-action-primary); opacity: 0.6"
				></span>
				<span
					class="relative inline-flex h-1.5 w-1.5 rounded-full"
					style="background: var(--ls-action-primary)"
				></span>
			</span>
			NVDA · NVIDIA Corp · Daily
			<span
				class="num rounded-[2px] px-1 py-px text-[0.5625rem] uppercase tracking-widest"
				style="background: color-mix(in srgb, var(--ls-action-primary) 14%, transparent); color: var(--ls-action-primary)"
			>
				Live
			</span>
		</span>
		<span class="label">Illustrative</span>
	</figcaption>

	<div class="mt-3 lg:-ml-10 lg:-mr-20">
		<svg
			class="crop-edges block h-auto w-full"
			viewBox={`0 0 ${W} ${H}`}
			fill="none"
			role="img"
			aria-label={`Illustrative daily candles for NVDA across 32 sessions. Price rallies to 176, pulls back to 164, then breaks out on the final session to ${money(nvdaCandles[nvdaCandles.length - 1].c)}, clearing the armed price target of ${money(nvdaTarget)}.`}
		>
			{#each gridPrices as price (price)}
				<line x1={0} x2={W} y1={py(price)} y2={py(price)} stroke="var(--ls-border-subtle)" stroke-width="1" />
			{/each}

			<path
				d={maPath}
				stroke="var(--ls-content-muted)"
				stroke-width="1.25"
				stroke-linejoin="round"
				opacity="0.55"
			></path>

			{#each nvdaCandles as d, i (i)}
				{@const up = d.c >= d.o}
				{@const colour = up ? 'var(--ls-status-positive)' : 'var(--ls-status-negative)'}
				{@const top = py(Math.max(d.o, d.c))}
				{@const bottom = py(Math.min(d.o, d.c))}
				<g opacity={i === nvdaCandles.length - 1 ? 1 : 0.82}>
					<line x1={cx(i)} x2={cx(i)} y1={py(d.h)} y2={py(d.l)} stroke={colour} stroke-width="1" />
					<rect
						x={cx(i) - body / 2}
						y={top}
						width={body}
						height={Math.max(bottom - top, 1)}
						fill={colour}
					/>
					<rect
						x={cx(i) - body / 2}
						y={vy(d.v)}
						width={body}
						height={VOL_BOT - vy(d.v)}
						fill={colour}
						opacity="0.22"
					/>
				</g>
			{/each}

			<!-- The armed rule, and the session that clears it -->
			<line
				x1={PLOT_L}
				x2={PLOT_R}
				y1={py(nvdaTarget)}
				y2={py(nvdaTarget)}
				stroke="var(--ls-emphasis)"
				stroke-width="1"
				stroke-dasharray="5 4"
			></line>
			<circle cx={cx(nvdaCandles.length - 1)} cy={py(nvdaTarget)} r="3.5" fill="var(--ls-emphasis)"></circle>
		</svg>
	</div>
</figure>
