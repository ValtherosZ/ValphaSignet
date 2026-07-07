<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import Zap from '@lucide/svelte/icons/zap';
	import X from '@lucide/svelte/icons/x';

	interface NewsItem {
		headline: string;
		source: string;
		url: string;
		datetime?: number;
		summary?: string;
		related?: string;
	}

	// --- Tracked symbols (watchlist + open positions) ---
	const watchlist = useWatchlist();
	const portfolio = usePortfolio();

	const trackedSymbols = $derived.by<string[]>(() => {
		const wl = (watchlist.data ?? []).map((r) => r.symbol.toUpperCase());
		const pos = (portfolio.data?.positions ?? []).map((p) => p.symbol.toUpperCase());
		return [...new Set([...wl, ...pos])];
	});

	function mentionsTrackedSymbol(n: NewsItem): boolean {
		if (trackedSymbols.length === 0) return false;
		const hay = `${n.headline} ${n.summary ?? ''} ${n.related ?? ''}`.toUpperCase();
		return trackedSymbols.some((sym) => hay.includes(sym));
	}

	function timeAgo(ts?: number): string {
		if (!ts) return '';
		const secs = Math.floor(Date.now() / 1000 - ts);
		if (secs < 60) return 'just now';
		if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
		if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
		return `${Math.floor(secs / 86400)}d ago`;
	}

	const query = createQuery<NewsItem[]>(() => ({
		// Query key is just ['market-news', 'breaking'] — the data is no longer
		// filtered by tracked symbols (we render every headline), so the cache
		// doesn't need to fragment per-symbol-set. Means adding/removing a
		// watchlist item no longer invalidates the news cache.
		queryKey: ['market-news', 'breaking'],
		queryFn: async () => {
			const res = await fetch('/api/market-news?limit=50');
			if (!res.ok) return [];
			return (await res.json()) as NewsItem[];
		},
		refetchInterval: 120_000,
		staleTime: 120_000,
		retry: 1
	}));

	// Show latest headlines unfiltered — the banner was previously gated on
	// whether a headline mentioned a tracked symbol, which left it invisible
	// for users with no watchlist/positions AND on macro-heavy news days when
	// no ticker happens to appear. Now we always surface the latest news; the
	// optional per-symbol highlight badge (below) still fires when a tracked
	// ticker does happen to appear in the headline.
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
		for (const n of breaking) next.add(n.headline);
		dismissedHeadlines = next;
		try {
			sessionStorage.setItem(DISMISS_KEY, JSON.stringify([...next]));
		} catch {}
	}

	const visible = $derived(
		breaking.find((n, i) => i >= activeIdx && !dismissedHeadlines.has(n.headline))
			?? breaking.find((n) => !dismissedHeadlines.has(n.headline))
	);

	const matchedSymbol = $derived.by(() => {
		if (!visible) return '';
		const hay = `${visible.headline} ${visible.summary ?? ''} ${visible.related ?? ''}`.toUpperCase();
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
			title={visible.headline}
		>
			{#if matchedSymbol}
				<span class="mr-1.5 inline-block rounded bg-red-500/20 px-1.5 py-0.5 align-middle text-xs font-bold text-red-600">
					{matchedSymbol}
				</span>
			{/if}
			{visible.headline}
		</a>
		<span class="hidden shrink-0 items-center gap-2 text-xs text-muted-foreground sm:flex">
			<span class="truncate">{visible.source}</span>
			<span>·</span>
			<span class="tabular-nums">{timeAgo(visible.datetime)}</span>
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
