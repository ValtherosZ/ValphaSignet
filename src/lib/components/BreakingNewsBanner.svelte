<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import StockLogo from './StockLogo.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { loadMarketNews } from '$lib/queries/news';
	import { queryKeys } from '$lib/queries/keys';
	import type { UnifiedNewsItem } from '$lib/api/news';
	import Zap from '@lucide/svelte/icons/zap';
	import X from '@lucide/svelte/icons/x';

	const watchlist = useWatchlist();
	const portfolio = usePortfolio();

	const trackedSymbols = $derived.by<string[]>(() => {
		const wl = (watchlist.data ?? []).map((r) => r.symbol.toUpperCase());
		const pos = (portfolio.data?.positions ?? []).map((p) => p.symbol.toUpperCase());
		return [...new Set([...wl, ...pos])];
	});

	function timeAgo(ts: number | null | undefined): string {
		if (!ts) return '';
		const secs = Math.floor(Date.now() / 1000 - ts);
		if (secs < 60) return 'just now';
		if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
		if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
		return `${Math.floor(secs / 86400)}d ago`;
	}

	const query = createQuery<UnifiedNewsItem[]>(() => ({
		queryKey: queryKeys.news.market(50),
		queryFn: () => loadMarketNews(50),
		staleTime: 60_000,
		retry: 1,
		refetchInterval: 120_000
	}));

	const breaking = $derived((query.data ?? []).slice(0, 5));

	let activeIdx = $state(0);
	$effect(() => {
		if (breaking.length <= 1) return;
		const t = setInterval(() => {
			activeIdx = (activeIdx + 1) % breaking.length;
		}, 6000);
		return () => clearInterval(t);
	});

	const DISMISS_KEY = 'breaking-news-dismissed';
	let dismissedHeadlines = $state<Set<string>>(new Set());
	$effect(() => {
		try {
			const raw = sessionStorage.getItem(DISMISS_KEY);
			if (raw) dismissedHeadlines = new Set(JSON.parse(raw));
		} catch {}
	});

	function dismiss() {
		const next = new Set(dismissedHeadlines);
		for (const n of breaking) next.add(n.title);
		dismissedHeadlines = next;
		try {
			sessionStorage.setItem(DISMISS_KEY, JSON.stringify([...next]));
		} catch {}
	}

	const visible = $derived(
		breaking.find((n, i) => i >= activeIdx && !dismissedHeadlines.has(n.title))
			?? breaking.find((n) => !dismissedHeadlines.has(n.title))
	);

	const matchedSymbol = $derived.by(() => {
		if (!visible) return '';
		const hay = `${visible.title} ${visible.summary ?? ''} ${visible.relatedSymbols.join(' ')}`.toUpperCase();
		return trackedSymbols.find((sym) => hay.includes(sym)) ?? '';
	});
</script>

{#if query.data && visible}
	<div
		class="flex items-center gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm"
		role="alert"
	>
		<span class="flex shrink-0 items-center gap-1.5 font-semibold text-red-500">
			<Zap class="h-4 w-4 animate-pulse" />
			<span class="hidden sm:inline">Breaking</span>
		</span>
		<a
			href={visible.url || '#'}
			target="_blank"
			rel="noopener"
			class="min-w-0 flex-1 truncate font-medium text-foreground hover:underline"
			title={visible.title}
		>
			{#if matchedSymbol}
				<span class="mr-1.5 inline-flex items-center gap-1 rounded bg-red-500/20 px-1.5 py-0.5 align-middle text-xs font-bold text-red-600">
					<StockLogo symbol={matchedSymbol} size="xs" />
					{matchedSymbol}
				</span>
			{/if}
			{visible.title}
		</a>
		<span class="hidden shrink-0 items-center gap-2 text-xs text-muted-foreground sm:flex">
			<span class="truncate">{visible.source}</span>
			<span>·</span>
			<span class="tabular-nums">{timeAgo(visible.publishedAt)}</span>
			{#if breaking.length > 1}
				<span>·</span>
				<span class="tabular-nums">{activeIdx + 1}/{breaking.length}</span>
			{/if}
		</span>
		<button
			type="button"
			onclick={dismiss}
			aria-label="Dismiss breaking news"
			class="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-red-500/15 hover:text-foreground"
		>
			<X class="h-3.5 w-3.5" />
		</button>
	</div>
{/if}
