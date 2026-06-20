<script lang="ts">
	import type { Asset } from '$lib/db/types';
	import {
		Table,
		TableBody,
		TableCell,
		TableHead,
		TableHeader,
		TableRow
	} from '$lib/components/ui/table';

	let { items }: { items: Asset[] } = $props();
</script>

{#if items.length === 0}
	<p class="py-6 text-center text-sm text-muted-foreground">No open positions.</p>
{:else}
	<Table>
		<TableHeader>
			<TableRow>
				<TableHead>Symbol</TableHead>
				<TableHead>Qty</TableHead>
				<TableHead>Avg Cost</TableHead>
			</TableRow>
		</TableHeader>
		<TableBody>
			{#each items as a (a.id)}
				<TableRow>
					<TableCell class="font-medium">{a.symbol}</TableCell>
					<TableCell class="num">{a.quantity}</TableCell>
					<TableCell class="num">${a.average_cost.toFixed(2)}</TableCell>
				</TableRow>
			{/each}
		</TableBody>
	</Table>
{/if}
