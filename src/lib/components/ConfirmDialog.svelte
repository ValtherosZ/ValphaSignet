<!--
	Shared destructive-action confirmation. Wraps the existing Dialog
	primitives so every "are you sure?" in the app looks and behaves the same.
	Parent owns `open` (bind:open) and passes onconfirm; pending disables both
	buttons while the mutation runs.
-->
<script lang="ts">
	import {
		Dialog,
		DialogContent,
		Description,
		Footer,
		Header,
		Title
	} from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';

	let {
		open = $bindable(false),
		title,
		description = '',
		confirmLabel = 'Confirm',
		cancelLabel = 'Cancel',
		destructive = true,
		pending = false,
		onconfirm
	}: {
		open?: boolean;
		title: string;
		description?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		destructive?: boolean;
		pending?: boolean;
		onconfirm: () => void | Promise<void>;
	} = $props();
</script>

<Dialog bind:open>
	<DialogContent class="max-w-sm">
		<Header>
			<Title class="flex items-center gap-2">
				{#if destructive}
					<TriangleAlert class="size-4 shrink-0 text-destructive" />
				{/if}
				{title}
			</Title>
			{#if description}
				<Description>{description}</Description>
			{/if}
		</Header>
		<Footer>
			<Button variant="outline" onclick={() => (open = false)} disabled={pending}>
				{cancelLabel}
			</Button>
			<Button variant={destructive ? 'destructive' : 'default'} onclick={onconfirm} disabled={pending}>
				{pending ? 'Working…' : confirmLabel}
			</Button>
		</Footer>
	</DialogContent>
</Dialog>
