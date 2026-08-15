<script lang="ts">
	import { onMount } from 'svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Control from './spine/Control.svelte';
	import Deliver from './spine/Deliver.svelte';
	import Detect from './spine/Detect.svelte';
	import Explain from './spine/Explain.svelte';
	import Review from './spine/Review.svelte';
	import Watch from './spine/Watch.svelte';

	const chapters = [
		{ index: '01', label: 'Watch', href: '#watch' },
		{ index: '02', label: 'Detect', href: '#detect' },
		{ index: '03', label: 'Explain', href: '#explain' },
		{ index: '04', label: 'Deliver', href: '#deliver' },
		{ index: '05', label: 'Review', href: '#review' },
		{ index: '06', label: 'Control', href: '#control' }
	];

	/* Rail scroll-spy: marks the chapter whose heading last crossed the top
	   third of the viewport. Progressive enhancement — the links work without it. */
	let current = $state('watch');

	onMount(() => {
		const targets = chapters
			.map((c) => document.getElementById(c.href.slice(1)))
			.filter((el): el is HTMLElement => Boolean(el));
		if (!targets.length) return;

		const observer = new IntersectionObserver(
			(entries) => {
				const visible = entries
					.filter((entry) => entry.isIntersecting)
					.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
				if (visible) current = visible.target.id;
			},
			{ rootMargin: '-15% 0px -70% 0px' }
		);

		targets.forEach((target) => observer.observe(target));
		return () => observer.disconnect();
	});
</script>

<!--
	One continuous ruled frame carries the whole product story. Cells auto-flow
	into the three content columns beside a rail that spans every row, and each
	chapter deliberately takes a different shape so the frame reads as one
	system rather than one repeated block. Every chapter is written text-first,
	so DOM order is also the mobile reading order.
-->
<section>
	<div class="mx-auto max-w-[86rem] px-5 sm:px-8">
		<div class="max-w-[46rem] py-20 lg:py-32" use:motionReveal>
			<h2 class="text-[2rem] font-semibold leading-[1.1] text-ink sm:text-[2.5rem]">
				What happens between a price moving and you deciding to act.
			</h2>
			<p class="mt-5 text-[1.0625rem] leading-relaxed text-ink-2">
				Four steps run whether you are looking or not — watch, detect, explain, deliver. Two more
				decide whether the result is worth trusting: what the record shows afterwards, and what the
				service is never allowed to touch.
			</p>
		</div>
	</div>

	<div class="mx-auto max-w-[86rem] px-5 pb-20 sm:px-8 lg:pb-32">
		<div class="ruled grid grid-cols-1 lg:grid-cols-[14rem_repeat(3,minmax(0,1fr))]">
			<!-- Persistent rail: the index stays beside every chapter, start to end. -->
			<div class="lg:row-span-13">
				<div class="p-5 sm:px-7 sm:py-6 lg:sticky lg:top-[4.5rem]">
					<ul>
						{#each chapters as chapter (chapter.index)}
							<li>
								<a
									href={chapter.href}
									class="rail-link"
									aria-current={current === chapter.href.slice(1) ? 'true' : 'false'}
								>
									<span class="rail-index num text-[0.6875rem] text-ink-3">{chapter.index}</span>
									<span class="text-[0.9375rem]">{chapter.label}</span>
								</a>
							</li>
						{/each}
					</ul>
					<p class="mt-5 border-t border-hairline pt-4 text-[0.75rem] leading-relaxed text-ink-3">
						Sample portfolio: 7 positions across US stocks, ETFs and crypto. All figures on this page
						are illustrative.
					</p>
				</div>
			</div>

			<Watch />
			<Detect />
			<Explain />
			<Deliver />
			<Review />
			<Control />
		</div>
	</div>
</section>
