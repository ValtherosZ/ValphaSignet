<script lang="ts">
	import { onImgError } from '$lib/actions/onImgError';
	import type { UnifiedNewsItem } from '$lib/api/news';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { Button } from '$lib/components/ui/button';
	import FileText from '@lucide/svelte/icons/file-text';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import AlertTriangle from '@lucide/svelte/icons/alert-triangle';
	import { lang, locale } from '$lib/i18n';
	import { useNow } from '$lib/time/use-now.svelte';

	let {
		items = [],
		loading = false,
		maxItems,
		error = false,
		partialFailure = false,
		onRetry,
	}: {
		items?: UnifiedNewsItem[];
		loading?: boolean;
		maxItems?: number;
		error?: boolean;
		partialFailure?: boolean;
		onRetry?: () => void;
	} = $props();

	const displayItems = $derived(maxItems ? (items ?? []).slice(0, maxItems) : (items ?? []));

	// Broken/ORB-blocked thumbnails swap to the placeholder icon instead of
	// leaving an empty gap (the old onerror just set display:none).
	let erroredImages = $state(new Set<string>());

	/**
	 * Route cross-origin news images through the same-origin /api/news-image
	 * proxy. The server validates the upstream is actually an image and serves
	 * a clean SVG placeholder for broken ones — so the browser never logs an
	 * ORB block. Non-http(s) / relative URLs pass through unchanged.
	 */
	function imgUrl(src: string): string {
		return src.startsWith('http') ? `/api/news-image?url=${encodeURIComponent(src)}` : src;
	}

	// Hydration-stable clock (see use-now.svelte): Date.now() in render
	// crossed unit boundaries between SSR and hydration → 6×
	// hydration_mismatch on the dashboard card.
	const clock = useNow();

	function timeAgo(ts: number | null): string {
		if (ts === null) return 'date unknown';
		if (!clock.now) return '';
		const diff = clock.now - ts;
		const min = Math.floor(diff / 60_000);
		if (min < 1) return 'just now';
		if (min < 60) return `${min}m ago`;
		const hr = Math.floor(min / 60);
		if (hr < 24) return `${hr}h ago`;
		const days = Math.floor(hr / 24);
		if (days < 7) return `${days}d ago`;
		return new Date(ts).toLocaleDateString(locale($lang), { month: 'short', day: 'numeric' });
	}
</script>

{#if loading}
	<div class="space-y-3">
		{#each Array(5) as _}
			<div class="flex gap-3">
				<Skeleton class="h-12 w-12 shrink-0 rounded-md" />
				<div class="flex-1 space-y-1.5">
					<Skeleton class="h-4 w-full" />
					<Skeleton class="h-3 w-1/2" />
				</div>
			</div>
		{/each}
	</div>
{:else if error && displayItems.length === 0}
	<div class="flex flex-col items-center gap-3 py-6 text-center">
		<p class="text-sm text-muted-foreground">Failed to load. Please try again.</p>
		{#if onRetry}
			<Button size="sm" variant="outline" onclick={onRetry}>
				<RefreshCw class="h-4 w-4" />
				Retry
			</Button>
		{/if}
	</div>
{:else if displayItems.length === 0}
	<p class="py-6 text-center text-sm text-muted-foreground">No news available.</p>
{:else}
	{#if partialFailure}
		<div class="mb-3 flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-600 dark:text-amber-500">
			<AlertTriangle class="h-3.5 w-3.5 shrink-0" />
			<span>Some sources unavailable — showing partial results.</span>
		</div>
	{/if}
	<div class="divide-y divide-border">
		{#each displayItems as item, i (`${item.id ?? 'n'}-${i}`)}
			<a
				href={item.url}
				target="_blank"
				rel="noopener noreferrer"
				class="group flex gap-3 py-3 first:pt-0 last:pb-0 transition-colors hover:bg-accent/50 -mx-2 rounded-md px-2"
			>
			{#if item.image && !erroredImages.has(item.id)}
				<img
					src={imgUrl(item.image)}
					alt=""
					class="h-12 w-12 shrink-0 rounded-md object-cover"
					loading="lazy"
					use:onImgError={() => {
						erroredImages = new Set([...erroredImages, item.id]);
					}}
				/>
			{:else}
				<div
					class="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-muted"
				>
					{#if item.kind === 'filing'}
						<FileText class="h-5 w-5 text-muted-foreground" />
					{:else}
						<ExternalLink class="h-5 w-5 text-muted-foreground" />
					{/if}
				</div>
			{/if}

				<div class="min-w-0 flex-1">
					<p
						class="line-clamp-2 text-sm font-medium leading-snug group-hover:text-accent-foreground"
					>
						{item.title}
					</p>
					<div class="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
						<span class="truncate font-medium">{item.source}</span>
						<span aria-hidden="true">·</span>
						<span class="shrink-0">{timeAgo(item.publishedAt)}</span>
						{#if item.formType}
							<span class="shrink-0 rounded bg-muted px-1.5 py-0.5 font-medium">{item.formType}</span>
						{/if}
					</div>
				</div>
			</a>
		{/each}
	</div>
{/if}
