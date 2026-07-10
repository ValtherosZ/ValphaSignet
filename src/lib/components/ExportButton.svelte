<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import FileDown from '@lucide/svelte/icons/file-down';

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

<Button {disabled} variant="outline" size="sm" {onclick}>
	<FileDown class="size-3.5" />
	{label}
</Button>
