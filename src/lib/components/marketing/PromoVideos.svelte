<script lang="ts">
	import { onMount } from 'svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Play from '@lucide/svelte/icons/play';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';

	// Template refs (Svelte 5 — plain let for bind:this).
	let aEl: HTMLVideoElement;
	let bEl: HTMLVideoElement;

	let aMuted = $state(true);
	let bPlaying = $state(false);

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

<section id="promo" class="scroll-mt-20 px-5 py-20 sm:px-8 lg:py-24" use:motionReveal>
	<div class="mx-auto max-w-[86rem]">
		<p class="label"><span class="text-ink-3">30s</span> — See it move</p>
		<h3 class="mt-3 text-[1.5rem] font-semibold leading-tight text-ink">
			The whole story, in half a minute.
		</h3>
		<p class="mt-3.5 max-w-[38rem] text-[0.9375rem] leading-relaxed text-ink-2">
			Two cuts of the same idea: the market moves, ValphaSignet watches it for you, and the
			moment something matters — you know first. Sound on.
		</p>

		<div class="mx-auto mt-12 grid max-w-[44rem] gap-10 sm:grid-cols-2">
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
					></video>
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
					></video>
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
