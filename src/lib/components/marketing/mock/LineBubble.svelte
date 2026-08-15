<script lang="ts">
	import { positions } from '$lib/data/portfolio';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Sparkline from './Sparkline.svelte';

	let { class: className = '' }: { class?: string } = $props();

	const nvda = positions.find((p) => p.symbol === 'NVDA')!;
</script>

<div class="mock overflow-hidden {className}">
	<div class="mock-head">
		<div class="flex items-center gap-2">
			<MessageSquare size={13} class="text-ink-3" />
			<span class="label text-ink-2">LINE · ValphaSignet</span>
		</div>
		<span class="label">Illustrative</span>
	</div>

	<div class="bg-surface-2/60 px-3.5 pb-4">
		<!-- The thread continues above the frame: this morning's briefing is
		     cropped off so the alert reads as one message among others. -->
		<div class="crop-t pt-5">
			<div class="flex items-end gap-2">
				<span class="mb-1 h-7 w-7 shrink-0"></span>
				<div
					class="max-w-[17rem] rounded-[10px] rounded-bl-[2px] border border-hairline bg-surface-card px-3 py-2"
				>
					<p class="num text-[0.625rem] uppercase tracking-widest text-ink-3">
						Daily briefing · 08:00
					</p>
					<p class="mt-1 text-[0.75rem] leading-relaxed text-ink-2">
						Your portfolio opened up 1.30%, led by NVDA and BTC. Six of seven positions are inside
						their normal range.
					</p>
				</div>
			</div>
		</div>

		<p class="num py-3 text-center text-[0.625rem] uppercase tracking-widest text-ink-3">14:32</p>

		<div class="flex items-end gap-2">
			<span
				class="mb-1 grid h-7 w-7 shrink-0 place-items-center rounded-[3px] border border-hairline bg-surface-card"
			>
				<svg width="14" height="14" viewBox="0 0 22 22" fill="none" aria-hidden="true">
					<path
						d="M4 15.5 L8 11.5 L11 13.5 L17 6.5"
						stroke="var(--ls-action-primary)"
						stroke-width="2"
						stroke-linecap="square"
					></path>
					<circle cx="17" cy="6.5" r="2.5" fill="var(--ls-emphasis)"></circle>
				</svg>
			</span>

			<!-- The Flex bubble: price, day change, sparkline and the AI context in
			     one message, so the alert does not need a second app to be useful. -->
			<div
				class="min-w-0 max-w-[19rem] flex-1 rounded-[10px] rounded-bl-[2px] border border-hairline bg-surface-card"
			>
				<div class="flex items-center justify-between gap-2 border-b border-hairline px-3 py-2">
					<span
						class="num text-[0.625rem] uppercase tracking-widest"
						style="color: var(--ls-emphasis-strong)">Price alert</span
					>
					<span class="num text-[0.625rem] text-ink-3">14:32</span>
				</div>

				<div class="px-3 py-2.5">
					<p class="num text-[0.8125rem] font-medium text-ink">
						{nvda.symbol}<span class="text-ink-3">· {nvda.name}</span>
					</p>
					<div class="mt-1.5 flex items-end justify-between gap-3">
						<p class="figure text-[1.25rem] leading-none text-ink">178.42</p>
						<p class="num text-[0.75rem]" style="color: var(--ls-status-positive)">
							+7.21 (+4.21%)
						</p>
					</div>
					<Sparkline values={nvda.spark} width={240} height={38} fill class="mt-2.5 block h-9 w-full" />
					<p class="num mt-1.5 text-[0.6875rem] text-ink-3">
						Target 178.00 crossed · 12 Aug — 14 Aug
					</p>
				</div>

				<p class="border-t border-hairline px-3 py-2.5 text-[0.75rem] leading-relaxed text-ink-2">
					Likely driven by ASML's above-consensus Q3 guidance and two target raises since 12 Aug.
					Semis +2.1% today.
				</p>

				<div class="grid grid-cols-2 border-t border-hairline">
					<span
						class="border-r border-hairline px-3 py-2 text-center text-[0.75rem] font-medium"
						style="color: var(--ls-action-primary)">Open position</span
					>
					<span class="px-3 py-2 text-center text-[0.75rem] text-ink-3">Mute 24h</span>
				</div>
			</div>
		</div>

		<p class="num mt-1.5 pl-9 text-[0.625rem] text-ink-3">Delivered · Read 14:32</p>
	</div>
</div>
