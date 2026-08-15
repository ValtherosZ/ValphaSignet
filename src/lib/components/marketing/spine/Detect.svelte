<script lang="ts">
	import AlertRules from '../mock/AlertRules.svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
</script>

<!-- Row 3 — 1 + 2 -->
<div id="detect" class="scroll-mt-20 p-5 sm:p-7 lg:p-9" use:motionReveal>
	<p class="label"><span class="text-ink-3">02</span> — Detect</p>
	<h3 class="mt-3 text-[1.5rem] font-semibold leading-tight text-ink">
		You decide what counts as news.
	</h3>
	<p class="mt-3.5 text-[0.9375rem] leading-relaxed text-ink-2">
		Price targets, RSI levels and unusual-move thresholds are set per position, with the channels
		chosen per rule. A rule stays armed until it crosses; crossing once is what makes it a
		notification.
	</p>
	<p class="mt-4 border-t border-hairline pt-4 text-[0.8125rem] leading-relaxed text-ink-3">
		Rules are yours, not a feed's. Nothing is pushed to you because it was trending.
	</p>
</div>

<div class="p-5 sm:p-7 lg:col-span-2 lg:p-9" use:motionReveal={{ delay: 120 }}>
	<AlertRules />
</div>
