<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';
	import Check from '@lucide/svelte/icons/check';
	import X from '@lucide/svelte/icons/x';
	import Minus from '@lucide/svelte/icons/minus';

	const does = [
		'Reads only the positions and trades you enter yourself',
		'Signs you in with OAuth through Clerk',
		'Stores portfolio data encrypted with 256-bit AES in Supabase',
		'Lets you delete a portfolio, or cancel a plan, from Settings'
	];

	const never = [
		'Asks for brokerage credentials',
		'Connects to a bank account',
		'Places, cancels or routes an order',
		'Holds, moves or has access to your money'
	];
</script>

<!-- Row 12 — statement, then the two halves of the promise -->
<div id="control" class="scroll-mt-20 p-5 sm:p-7 lg:p-9" use:motionReveal>
	<p class="label"><span class="text-ink-3">06</span> — Control</p>
	<h3 class="mt-3 text-[1.5rem] font-semibold leading-tight text-ink">Read-only, by construction.</h3>
	<p class="mt-3.5 text-[0.9375rem] leading-relaxed text-ink-2">
		Manual entry is the trade-off ValphaSignet makes on purpose: a little setup, in exchange for a
		service that has nothing to connect to and nothing to lose on your behalf.
	</p>
</div>

<div class="p-5 sm:p-7 lg:p-9" use:motionReveal>
	<p class="flex items-center gap-2">
		<LockKeyhole size={14} class="text-action" />
		<span class="label text-ink-2">What it does</span>
	</p>
	<ul class="mt-4 space-y-3">
		{#each does as item (item)}
			<li class="flex items-start gap-2.5 text-[0.875rem] leading-relaxed text-ink-2">
				<Check size={14} class="mt-[4px] text-action" />
				<span>{item}</span>
			</li>
		{/each}
	</ul>
</div>

<div class="p-5 sm:p-7 lg:p-9" use:motionReveal={{ delay: 120 }}>
	<p class="flex items-center gap-2">
		<X size={14} class="text-ink-3" />
		<span class="label text-ink-2">What it never does</span>
	</p>
	<ul class="mt-4 space-y-3">
		{#each never as item (item)}
			<li class="flex items-start gap-2.5 text-[0.875rem] leading-relaxed text-ink-3">
				<Minus size={14} class="mt-[4px] text-ink-3" />
				<span>{item}</span>
			</li>
		{/each}
	</ul>
</div>

<!-- Row 13 — the frame closes on the disclosure -->
<div class="p-5 sm:p-7 lg:col-span-3 lg:p-9" use:motionReveal>
	<p class="max-w-[62rem] text-[0.8125rem] leading-relaxed text-ink-3">
		ValphaSignet is a portfolio tracking and notification service, not a broker and not an adviser.
		Portfolio figures, quotes, alerts and briefings shown on this page are illustrative. AI
		explanations are interpretive and shown with their sources. Nothing here is investment advice.
	</p>
</div>
