<script lang="ts">
	import * as Dialog from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import Search from '@lucide/svelte/icons/search';
	import LineChart from '@lucide/svelte/icons/chart-line';
	import PanelLeft from '@lucide/svelte/icons/panel-left';
	import Wallet from '@lucide/svelte/icons/wallet';

	let { open = $bindable(false) }: { open?: boolean } = $props();

	// Static help content — the same product screenshot the landing features,
	// plus the four things every new user asks about. No data, no queries.
	const STEPS = [
		{
			icon: Search,
			title: 'Search anything',
			body: 'Press ⌘K anywhere (or the search box in the sidebar) to find any stock, ETF or coin — then open its page or add it straight to your portfolio.'
		},
		{
			icon: LineChart,
			title: 'Track what you hold',
			body: 'The dashboard shows live prices, today\u2019s P&L and unrealized gains for every position. Close a trade and it flows into Analytics automatically.'
		},
		{
			icon: PanelLeft,
			title: 'Navigate by section',
			body: 'The sidebar groups everything: your portfolio (Dashboard, Wallet, Analytics, Watchlist), tools (Calendar, Calculator, News), and settings.'
		},
		{
			icon: Wallet,
			title: 'Fund the wallet',
			body: 'Deposits and withdrawals live in Wallet & Account Balance — your cash, positions and full transaction log stay reconciled.'
		}
	];
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-w-lg">
		<Dialog.Header>
			<Dialog.Title>How ValphaSignet works</Dialog.Title>
			<Dialog.Description>The whole product on one screen.</Dialog.Description>
		</Dialog.Header>

		<div class="overflow-hidden rounded-lg border">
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
			{#each STEPS as step (step.title)}
				<div class="flex gap-3">
					<div class="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
						<step.icon class="size-4" />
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
