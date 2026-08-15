<script lang="ts">
	import BriefingCard from '../mock/BriefingCard.svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
</script>

<!-- Row 4 — full-span statement, a change of rhythm before the widest mock -->
<div id="explain" class="scroll-mt-20 p-5 sm:p-7 lg:col-span-3 lg:p-9" use:motionReveal>
	<p class="label"><span class="text-ink-3">03</span> — Explain</p>
	<h3 class="mt-3 max-w-[24ch] text-[1.5rem] font-semibold leading-tight text-ink">
		Why it moved, not just that it moved.
	</h3>
	<p class="mt-3.5 max-w-[52rem] text-[0.9375rem] leading-relaxed text-ink-2">
		Each significant move arrives with a plain-language read on the likely drivers, the filings and
		headlines behind them, and how far the position ran against its sector. The morning briefing does
		the same for the portfolio as a whole.
	</p>
</div>

<!-- Row 5 — 2 + 1 -->
<div class="p-5 sm:p-7 lg:col-span-2 lg:p-9" use:motionReveal>
	<BriefingCard />
</div>

<div class="p-5 sm:p-7 lg:p-9" use:motionReveal={{ delay: 120 }}>
	<p class="label">On the wording</p>
	<p class="mt-3 text-[0.9375rem] leading-relaxed text-ink-2">
		Written in hedged language on purpose. A driver is shown with its source and timestamp so you can
		disagree with it.
	</p>
	<p class="mt-4 border-t border-hairline pt-4 text-[0.8125rem] leading-relaxed text-ink-3">
		Explanations are interpretive. Where the evidence is thin the briefing says so, rather than
		inventing a cause for a move that had none.
	</p>
</div>
