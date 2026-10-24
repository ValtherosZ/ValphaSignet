<script lang="ts">
	import { onMount } from 'svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Play from '@lucide/svelte/icons/play';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import CenterFlow from '$lib/components/fx/CenterFlow.svelte';
	import OrbitingCircles from '$lib/components/fx/OrbitingCircles.svelte';
	import ParallaxPills from '$lib/components/fx/ParallaxPills.svelte';
	import ChannelEmail from '$lib/components/fx/ChannelEmail.svelte';
	import ChannelLine from '$lib/components/fx/ChannelLine.svelte';
	import ChannelTelegram from '$lib/components/fx/ChannelTelegram.svelte';
	import type { ParallaxPillDecor, ParallaxPillItem } from '$lib/components/fx/ParallaxPills.svelte';

	// Template refs (Svelte 5 — plain let for bind:this).
	let aEl: HTMLVideoElement;
	let bEl: HTMLVideoElement;

	let aMuted = $state(true);
	let bPlaying = $state(false);

	// Feature pills drifting around the section edges (decorative layer).
	const ink = 'var(--ls-content-primary, currentColor)';
	const ink2 = 'var(--ls-content-secondary, currentColor)';
	const featurePills: ParallaxPillItem[] = [
		{
			label: 'Live quotes',
			background: 'rgba(45, 212, 191, 0.14)',
			color: ink,
			x: 2,
			y: 16,
			width: 13,
			rotate: -5,
			parallax: 1.2
		},
		{
			label: 'Smart alerts',
			background: 'rgba(127, 127, 127, 0.12)',
			color: ink2,
			x: 83,
			y: 11,
			width: 14,
			rotate: 4
		},
		{
			label: 'AI insights',
			background: 'rgba(127, 127, 127, 0.12)',
			color: ink2,
			x: 4,
			y: 76,
			width: 12,
			rotate: 3
		},
		{
			label: 'Watchlist',
			background: 'rgba(45, 212, 191, 0.14)',
			color: ink,
			x: 84,
			y: 79,
			width: 12,
			rotate: -4,
			parallax: 1.15
		}
	];
	const decorPills: ParallaxPillDecor[] = [
		{ background: 'rgba(127, 127, 127, 0.08)', x: 22, y: 5, width: 5, rotate: -8 },
		{ background: 'rgba(127, 127, 127, 0.07)', x: 72, y: 42, width: 4, rotate: 6 },
		{ background: 'rgba(45, 212, 191, 0.09)', x: 13, y: 47, width: 4, rotate: -4 },
		{ background: 'rgba(127, 127, 127, 0.08)', x: 66, y: 90, width: 5, rotate: 7 },
		{ background: 'rgba(127, 127, 127, 0.06)', x: 42, y: 2, width: 4, rotate: 3 },
		{ background: 'rgba(45, 212, 191, 0.08)', x: 56, y: 94, width: 3.5, rotate: -6 }
	];

	onMount(() => {
		// A starts muted+looped only once scrolled into view; B stays on its
		// poster until clicked (its sound design is the point). Both ship
		// preload="none" — visitors who never reach the section download
		// nothing (landing capacity is SSR-bound, not bandwidth-bound, but
		// mobile data still matters).
		const io = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.target === aEl && entry.isIntersecting) {
						aEl.play().catch(() => {});
						io.unobserve(aEl);
					}
				}
			},
			{ threshold: 0.4 }
		);
		io.observe(aEl);
		return () => io.disconnect();
	});

	function toggleMute() {
		if (!aEl) return;
		aEl.muted = !aEl.muted;
		aMuted = aEl.muted;
		// Unmuting implies the user wants to follow from the top.
		if (!aEl.muted) aEl.currentTime = 0;
	}

	async function playB() {
		if (!bEl || bPlaying) return;
		bPlaying = true;
		try {
			await bEl.play();
		} catch {
			bPlaying = false;
		}
	}
</script>

{#snippet icLine()}
	<span class="ch-ping" style="animation-delay: 0s"><ChannelLine size={30} /></span>
{/snippet}
{#snippet icEmail()}
	<span class="ch-ping" style="animation-delay: 0.8s"><ChannelEmail size={26} /></span>
{/snippet}
{#snippet icTelegram()}
	<span class="ch-ping" style="animation-delay: 1.6s"><ChannelTelegram size={28} /></span>
{/snippet}

<section
	id="promo"
	class="relative isolate scroll-mt-20 overflow-hidden px-5 py-20 sm:px-8 lg:py-24"
	use:motionReveal
>
	<!-- Layer 0 — centre-flow particle streams (theme-aware canvas) -->
	<div class="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
		<CenterFlow
			class="opacity-50 [mask-image:radial-gradient(ellipse_60%_65%_at_50%_45%,black_30%,transparent_75%)]"
			density={0.9}
			speed={0.9}
		/>
	</div>

	<!-- Layer 1 — cursor-parallax feature pills (desktop only) -->
	<div class="pointer-events-none absolute inset-0 -z-10 hidden lg:block" aria-hidden="true">
		<ParallaxPills
			width="100%"
			height="100%"
			pills={featurePills}
			backgroundPills={decorPills}
			disableEmptyPills={false}
			pillHeight={44}
			pillRadius={16}
			fontSize={14}
			parallaxStrength={26}
		/>
	</div>

	<div class="mx-auto max-w-[86rem]">
		<p class="label"><span class="text-ink-3">30s</span> — See it move</p>
		<h3 class="mt-3 text-[1.5rem] font-semibold leading-tight text-ink">
			The whole story, in half a minute.
		</h3>
		<p class="mt-3.5 max-w-[38rem] text-[0.9375rem] leading-relaxed text-ink-2">
			Two cuts of the same idea: the market moves, ValphaSignet watches it for you, and the
			moment something matters — you know first. Sound on.
		</p>

		<div class="relative mx-auto mt-12 grid max-w-[44rem] gap-10 sm:grid-cols-2">
			<!-- Orbiting finance icons, anchored in the gap between the two phones -->
			<div
				class="pointer-events-none absolute inset-0 hidden place-items-center lg:grid"
				aria-hidden="true"
			>
				<div class="relative grid h-[27rem] w-[27rem] place-items-center">
					<div class="absolute h-44 w-44 rounded-full bg-teal-400/10 blur-3xl"></div>
					<!-- "How it's sent": pulses radiate from the logo out to the channels -->
					<div class="send-pulse" style="animation-delay: 0s"></div>
					<div class="send-pulse" style="animation-delay: 0.8s"></div>
					<div class="send-pulse" style="animation-delay: 1.6s"></div>
					<!-- The app logo at the centre of the orbit -->
					<div
						class="relative grid h-[4.5rem] w-[4.5rem] place-items-center rounded-full border border-ink/10 bg-white shadow-xl"
					>
						<img
							src="/logo-square.png"
							alt="ValphaSignet"
							class="h-12 w-12 rounded-xl"
							loading="lazy"
						/>
					</div>
					<OrbitingCircles
						orbiters={[icLine, icEmail, icTelegram, icLine, icEmail]}
						iconSize={40}
						radius={160}
						duration={20}
					/>
					<OrbitingCircles
						orbiters={[icTelegram, icLine, icEmail]}
						iconSize={30}
						radius={100}
						duration={20}
						speed={2}
						reverse={true}
					/>
				</div>
			</div>

			<!-- A — ambient loop, muted by default -->
			<figure class="text-center">
				<div
					class="relative mx-auto aspect-[9/19] w-full max-w-[17.5rem] overflow-hidden rounded-[2.2rem] border-[7px] border-zinc-900 bg-zinc-900 shadow-2xl"
				>
					<video
						bind:this={aEl}
						src="/promo/valphasignet-promo-a.mp4"
						poster="/promo/valphasignet-promo-a.jpg"
						muted
						loop
						playsinline
						preload="none"
						class="h-full w-full object-cover"
					><track kind="captions" src="/promo/promo-captions.vtt" srclang="en" label="Music only" /></video>
					<button
						type="button"
						onclick={toggleMute}
						aria-label={aMuted ? 'Unmute promo video' : 'Mute promo video'}
						class="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition hover:bg-black/75"
					>
						{#if aMuted}<VolumeX size={16} />{:else}<Volume2 size={16} />{/if}
					</button>
				</div>
				<figcaption class="mt-4 text-[0.8125rem] text-ink-2">
					The loop — portfolio, alerts, AI explanations
				</figcaption>
			</figure>

			<!-- B — cinematic cut, click for sound -->
			<figure class="text-center">
				<div
					class="relative mx-auto aspect-[9/19] w-full max-w-[17.5rem] overflow-hidden rounded-[2.2rem] border-[7px] border-zinc-900 bg-zinc-900 shadow-2xl"
				>
					<video
						bind:this={bEl}
						src="/promo/valphasignet-promo-b.mp4"
						poster="/promo/valphasignet-promo-b.jpg"
						playsinline
						preload="none"
						onended={() => (bPlaying = false)}
						class="h-full w-full object-cover"
					><track kind="captions" src="/promo/promo-captions.vtt" srclang="en" label="Music only" /></video>
					{#if !bPlaying}
						<button
							type="button"
							onclick={playB}
							aria-label="Play promo video with sound"
							class="absolute inset-0 grid place-items-center bg-black/25 transition hover:bg-black/40"
						>
							<span class="grid h-14 w-14 place-items-center rounded-full bg-white/95 text-zinc-900 shadow-xl">
								<Play size={22} class="ml-0.5" />
							</span>
						</button>
					{/if}
				</div>
				<figcaption class="mt-4 text-[0.8125rem] text-ink-2">
					The story — tension, resolve, first to know
				</figcaption>
			</figure>
		</div>
	</div>
</section>

<style>
	/* "Sent" pulses — radiate from the centre logo to the orbiting channels. */
	.send-pulse {
		position: absolute;
		top: 50%;
		left: 50%;
		width: 1.5rem;
		height: 1.5rem;
		margin: -0.75rem 0 0 -0.75rem;
		border-radius: 9999px;
		border: 2px solid rgba(20, 184, 166, 0.55);
		animation: send-pulse 2.4s cubic-bezier(0.22, 1, 0.36, 1) infinite;
		pointer-events: none;
	}

	@keyframes send-pulse {
		0% {
			transform: scale(1);
			opacity: 0.7;
		}
		100% {
			transform: scale(14);
			opacity: 0;
		}
	}

	/* Channel "receive" glow — staggered to the pulse rhythm. */
	.ch-ping {
		display: inline-flex;
		border-radius: 9999px;
		animation: ch-ping 2.4s ease-out infinite;
	}

	@keyframes ch-ping {
		0%,
		55% {
			box-shadow: 0 0 0 0 rgba(20, 184, 166, 0);
		}
		62% {
			box-shadow: 0 0 0 6px rgba(20, 184, 166, 0.35);
		}
		100% {
			box-shadow: 0 0 0 14px rgba(20, 184, 166, 0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.send-pulse,
		.ch-ping {
			animation: none;
		}

		.send-pulse {
			opacity: 0.25;
		}
	}
</style>
