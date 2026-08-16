<script lang="ts">
	/**
	 * Plan-limit banner — shown when a tier limit is reached (watchlist
	 * items, positions, alert rules). Pre-emptive: rendered BEFORE the user
	 * hits the server's 403. Shared across pages; Alert-styled to match the
	 * app's feedback components.
	 */
	import * as Alert from '$lib/components/ui/alert/index.js';
	import { Button } from '$lib/components/ui/button';
	import Sparkles from '@lucide/svelte/icons/sparkles';

	let {
		message,
		title = 'Plan limit reached',
		buttonLabel = 'Upgrade'
	}: { message: string; title?: string; buttonLabel?: string } = $props();
</script>

<div class="flex items-start gap-3">
	<div class="flex-1">
		<Alert.Root>
			<Sparkles />
			<Alert.Title>{title}</Alert.Title>
			<Alert.Description>{message}</Alert.Description>
		</Alert.Root>
	</div>
	<Button size="sm" class="mt-1 shrink-0" href="/pricing" data-sveltekit-preload-data="hover">
		{buttonLabel}
	</Button>
</div>
