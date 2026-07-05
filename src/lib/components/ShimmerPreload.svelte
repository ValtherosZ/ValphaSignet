<script lang="ts">
	// Reusable shimmer preload UI — a shimmering "Loading…" label plus a set of
	// shimmer-bar placeholders that mirror the real layout. Uses the .shimmer
	// (text sweep) + .shimmer-bar (rectangle sweep) classes from globals.css.
	// Drop in wherever a page previously rendered Skeletons during data/route
	// load.
	let {
		label = 'Loading',
		/** Number of card-style placeholder blocks. */
		cards = 0,
		/** Card grid column classes, e.g. 'sm:grid-cols-2 lg:grid-cols-3'. */
		cardsClass = 'sm:grid-cols-2 lg:grid-cols-3',
		cardClass = 'h-24',
		/** Optional large hero block (e.g. a chart placeholder). */
		hero = false,
		heroClass = 'h-[300px]'
	}: {
		label?: string;
		cards?: number;
		cardsClass?: string;
		cardClass?: string;
		hero?: boolean;
		heroClass?: string;
	} = $props();

	const cardRows = $derived(Array.from({ length: cards }));
</script>

<div class="space-y-6 text-muted-foreground">
	<div class="flex items-center gap-2">
		<span class="shimmer text-sm font-medium">{label}…</span>
	</div>

	{#if cards > 0}
		<div class="grid gap-4 {cardsClass}">
			{#each cardRows as _, i (i)}
				<div class="shimmer-bar rounded-lg {cardClass} w-full"></div>
			{/each}
		</div>
	{/if}

	{#if hero}
		<div class="shimmer-bar rounded-lg {heroClass} w-full"></div>
	{/if}
</div>
