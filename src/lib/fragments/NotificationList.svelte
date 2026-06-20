<script lang="ts">
	import type { Notification } from '$lib/db/types';
	import { Badge } from '$lib/components/ui/badge';
	import { Card } from '$lib/components/ui/card';

	let { items }: { items: Notification[] } = $props();

	function severityVariant(sev: string) {
		if (sev === 'critical') return 'destructive';
		if (sev === 'warning') return 'default';
		return 'secondary';
	}
</script>

{#if items.length === 0}
	<p class="py-6 text-center text-sm text-muted-foreground">No unread notifications.</p>
{:else}
	<ul class="space-y-2">
		{#each items as n (n.id)}
			<li>
				<Card class="gap-0 p-3">
					<div class="flex items-center justify-between gap-2 text-sm">
						<span class="font-medium">{n.symbol || '—'} · {n.title}</span>
						<Badge variant={severityVariant(n.severity)}>{n.severity}</Badge>
					</div>
					{#if n.message}
						<p class="mt-1 text-sm text-muted-foreground">{n.message}</p>
					{/if}
				</Card>
			</li>
		{/each}
	</ul>
{/if}
