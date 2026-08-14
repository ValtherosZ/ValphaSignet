<script lang="ts">
	/**
	 * Plan-limit banner — shown when a tier limit is reached (watchlist
	 * items, positions, alert rules). Pre-emptive: rendered BEFORE the user
	 * hits the server's 403. Parity with the alerts-page banner, reusable.
	 */
	import { Card, CardContent } from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import Sparkles from '@lucide/svelte/icons/sparkles';

	let {
		message,
		title = 'Plan limit reached',
		buttonLabel = 'Upgrade'
	}: { message: string; title?: string; buttonLabel?: string } = $props();
</script>

<Card class="border-primary/30 bg-primary/5">
	<CardContent class="flex items-center gap-3 py-4">
		<div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
			<Sparkles class="size-5 text-primary" />
		</div>
		<div class="min-w-0 flex-1">
			<p class="text-sm font-medium">{title}</p>
			<p class="text-xs text-muted-foreground">{message}</p>
		</div>
		<Button size="sm" href="/pricing" data-sveltekit-preload-data="hover">{buttonLabel}</Button>
	</CardContent>
</Card>
