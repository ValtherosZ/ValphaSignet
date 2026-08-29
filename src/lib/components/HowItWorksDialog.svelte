<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import Search from '@lucide/svelte/icons/search';
	import LineChart from '@lucide/svelte/icons/chart-line';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import Newspaper from '@lucide/svelte/icons/newspaper';
	import Wallet from '@lucide/svelte/icons/wallet';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	// Static help content — the same product screenshot the landing features,
	// plus the five loops every new user asks about. No data, no queries.
	// Each lesson carries its own vivid accent (chip bg + icon + number badge).
	const STEPS = [
		{
			icon: Search,
			accent: 'bg-teal-500/10 text-teal-500',
			title: 'Search anything',
			body: 'Press ⌘K anywhere (or the search box in the sidebar) to find any stock, ETF or coin — then open its page or add it straight to your portfolio.'
		},
		{
			icon: LineChart,
			accent: 'bg-amber-500/10 text-amber-500',
			title: 'Track what you hold',
			body: 'The dashboard shows live prices, today\u2019s P&L and unrealized gains for every position. Close a trade and it flows into Trade History & Analytics automatically.'
		},
		{
			icon: BellRing,
			accent: 'bg-red-500/10 text-red-500',
			title: 'Alerts that reach you',
			body: 'Set price or metric rules and get notified in-app, on LINE, or by email — with an AI note explaining why it fired.'
		},
		{
			icon: Newspaper,
			accent: 'bg-sky-500/10 text-sky-500',
			title: 'Read the market',
			body: 'News with real photos, sector performance, SEC filings, the economic calendar and the screener — all grouped under Tools in the sidebar.'
		},
		{
			icon: Wallet,
			accent: 'bg-violet-500/10 text-violet-500',
			title: 'Fund the wallet',
			body: 'Deposits and withdrawals live in Wallet & Account Balance — your cash, positions and full transaction log stay reconciled.'
		}
	];
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-w-xl">
		<Dialog.Header>
			<Dialog.Title>The whole picture. One screen.</Dialog.Title>
			<Dialog.Description>
				Holdings, live quotes, alerts and analytics — everything you own, in one calm dashboard.
			</Dialog.Description>
		</Dialog.Header>

		<div class="overflow-hidden rounded-lg border shadow-sm">
			<img
				src="/og-landing.png"
				alt="ValphaSignet dashboard — holdings, live quotes and alerts on one screen"
				class="block w-full"
				width="1200"
				height="630"
				loading="lazy"
				decoding="async"
			/>
		</div>

		<div class="mt-4 space-y-4">
			{#each STEPS as step, i (step.title)}
				<div use:motionReveal={{ delay: i * 60, y: 10 }} class="flex gap-3">
					<div
						class="relative mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl {step.accent}"
					>
						<step.icon class="size-5" />
						<span
							class="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-foreground text-[9px] font-bold text-background"
						>
							{i + 1}
						</span>
					</div>
					<div class="min-w-0">
						<p class="text-sm font-medium">{step.title}</p>
						<p class="mt-0.5 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
					</div>
				</div>
			{/each}
		</div>

		<Dialog.Footer>
			<Button onclick={() => (open = false)}>Got it</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
