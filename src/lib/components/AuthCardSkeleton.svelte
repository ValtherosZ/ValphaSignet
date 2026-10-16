<script lang="ts">
	import { Skeleton } from '$lib/components/ui/skeleton';

	/**
	 * Loading shell for the Clerk auth card — /login and /signup render
	 * NOTHING for the first 2-4s while clerk-js boots (the page is
	 * client-rendered), which read as a blank page on slow connections
	 * (2026-10-15 UX audit, MAJOR finding). This mirrors the loaded card's
	 * shape (heading, 3 OAuth buttons, divider, inputs, CTA) so hydration
	 * swaps like-for-like instead of popping a form out of nothing.
	 * 15s failure card stays the pages' own concern.
	 */
	let {
		rows = 2,
		heading = 'h-6 w-40',
		sub = 'h-3 w-56'
	}: { rows?: number; heading?: string; sub?: string } = $props();
</script>

<div class="space-y-4" aria-busy="true" aria-label="Loading sign-in">
	<div class="rounded-xl border bg-card p-6 shadow-sm space-y-5">
		<div class="space-y-2">
			<Skeleton class="{heading} rounded-md" />
			<Skeleton class="{sub} rounded-md" />
		</div>
		<div class="space-y-2">
			<Skeleton class="h-9 w-full" />
			<Skeleton class="h-9 w-full" />
			<Skeleton class="h-9 w-full" />
		</div>
		<Skeleton class="mx-auto h-3 w-8" />
		<div class="space-y-2">
			{#each Array(rows) as _, i (i)}
				<Skeleton class="h-9 w-full" />
			{/each}
			<Skeleton class="h-9 w-full rounded-md" />
		</div>
	</div>
</div>
