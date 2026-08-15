<script lang="ts">
	import LineBubble from '../mock/LineBubble.svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Mail from '@lucide/svelte/icons/mail';
	import Smartphone from '@lucide/svelte/icons/smartphone';

	const channels = [
		{
			icon: MessageSquare,
			name: 'LINE',
			role: 'Primary',
			note: 'Full Flex bubble: price, day change, sparkline and context.',
			status: 'Delivered 14:32'
		},
		{
			icon: Mail,
			name: 'Email',
			role: 'Copy',
			note: 'The same alert with the chart attached, for the record.',
			status: 'Delivered 14:32'
		},
		{
			icon: Smartphone,
			name: 'In-app',
			role: 'Always on',
			note: 'Kept in the notification centre with the rest of the day.',
			status: 'Read 14:41'
		}
	];
</script>

<!-- Row 6 — 1 + 2, the tall staged cell -->
<div id="deliver" class="scroll-mt-20 p-5 sm:p-7 lg:p-9" use:motionReveal>
	<p class="label"><span class="text-ink-3">04</span> — Deliver</p>
	<h3 class="mt-3 text-[1.5rem] font-semibold leading-tight text-ink">
		It reaches you where you already are.
	</h3>
	<p class="mt-3.5 text-[0.9375rem] leading-relaxed text-ink-2">
		LINE is a first-class channel here, not an afterthought. The alert arrives as a single Flex bubble
		carrying the price, the day's change, a sparkline and the reason — enough to decide whether to
		open anything at all.
	</p>
	<p class="mt-4 border-t border-hairline pt-4 text-[0.8125rem] leading-relaxed text-ink-3">
		If a channel fails, the alert falls back to the next one rather than disappearing. Delivery state
		for every alert is visible in the notification centre.
	</p>
</div>

<div class="p-5 sm:p-7 lg:col-span-2 lg:p-9" use:motionReveal>
	<!-- The thread continues past the frame, so the bubble reads as one message
	     in a conversation rather than a specimen. -->
	<div class="mx-auto w-full max-w-[25rem]" style="filter: var(--ls-mock-drop)">
		<LineBubble />
	</div>
</div>

<!-- Row 7 — one cell per channel -->
{#each channels as channel, i (channel.name)}
	<div class="p-5 sm:p-7 lg:p-9" use:motionReveal={{ delay: i * 100 }}>
		<p class="flex items-center gap-2">
			<channel.icon size={15} class="text-ink-3" />
			<span class="text-[0.9375rem] font-medium text-ink">{channel.name}</span>
			<span class="label ml-auto">{channel.role}</span>
		</p>
		<p class="mt-3 text-[0.8125rem] leading-relaxed text-ink-2">{channel.note}</p>
		<p class="num mt-3 text-[0.6875rem] text-ink-3">{channel.status}</p>
	</div>
{/each}
