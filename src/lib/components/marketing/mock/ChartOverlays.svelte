<script lang="ts">
	import Target from '@lucide/svelte/icons/target';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import MessageSquare from '@lucide/svelte/icons/message-square';
</script>

<!--
	Small interface fragments that float over the chart rather than a single
	card sitting on it. Each one is a different moment of the same event: the
	rule that was armed, the alert that fired, the reason behind it, and where
	it landed. Below `lg` they drop into a plain stack under the chart.
-->

<div class="mt-5 flex flex-col gap-2.5 lg:mt-0 lg:block">
	<!-- The rule, anchored beside the level it watches -->
	<div class="chip flex items-center gap-2 px-2.5 py-1.5 lg:absolute lg:right-2 lg:top-[6%] lg:w-max">
		<Target size={12} class="text-emphasis" />
		<span class="num text-[0.6875rem] text-ink-2">Rule armed · Last ≥ 178.00</span>
	</div>

	<!-- The alert it produced -->
	<div class="chip px-3 py-2.5 lg:absolute lg:bottom-[20%] lg:left-0 lg:w-[14rem]">
		<p class="flex items-center gap-2">
			<BellRing size={12} class="text-emphasis" />
			<span class="label text-ink-2">Target reached</span>
			<span class="num ml-auto text-[0.625rem] text-ink-3">14:32</span>
		</p>
		<p class="mt-2 flex items-baseline justify-between gap-3">
			<span class="num text-[0.8125rem] font-medium text-ink">NVDA</span>
			<span class="figure text-[1rem] leading-none text-ink">178.42</span>
		</p>
		<p class="num mt-1 text-right text-[0.6875rem]" style="color: var(--ls-status-positive)">
			+7.21 (+4.21%)
		</p>
	</div>

	<!-- The reason -->
	<div
		class="chip flex items-start gap-2 px-3 py-2.5 lg:absolute lg:bottom-[1%] lg:left-[30%] lg:w-[16.5rem]"
	>
		<Sparkles size={12} class="mt-[3px] text-action" />
		<span class="text-[0.75rem] leading-relaxed text-ink-2">
			<span class="text-ink">Likely:</span> ASML guided Q3 above consensus, two target raises since
			12 Aug.
		</span>
	</div>

	<!-- Where it landed -->
	<div class="chip flex items-center gap-2 px-2.5 py-1.5 lg:absolute lg:bottom-[34%] lg:right-10 lg:w-max">
		<MessageSquare size={12} class="text-ink-3" />
		<span class="num text-[0.6875rem] text-ink-2">LINE · delivered 14:32</span>
	</div>
</div>
