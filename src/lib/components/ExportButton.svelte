<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import FileDown from '@lucide/svelte/icons/file-down';
	import Lock from '@lucide/svelte/icons/lock';

	const subscription = useSubscription();
	const isLocked = $derived(!subscription.data || subscription.data.status === 'free');

	let {
		label = 'Export',
		disabled = false,
		onclick
	}: {
		label?: string;
		disabled?: boolean;
		onclick: () => void;
	} = $props();
</script>

{#if isLocked}
	<Button disabled variant="outline" size="sm" title="Upgrade to Premium to export">
		<Lock class="size-3.5" />
		{label} <span class="text-[10px] text-muted-foreground">Premium</span>
	</Button>
{:else}
	<Button {disabled} variant="outline" size="sm" {onclick}>
		<FileDown class="size-3.5" />
		{label}
	</Button>
{/if}
