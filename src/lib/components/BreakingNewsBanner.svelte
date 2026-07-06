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

	// High-impact keywords that elevate a headline into "breaking".
	const BREAKING_KEYWORDS = [
		'earnings', 'beats', 'misses', 'guidance',
		'upgrade', 'downgrade', 'target price',
		'merger', 'acquisition', 'deal', 'buyout',
		'fda', 'approval', 'trial',
		'lawsuit', 'settlement', 'probe', 'investigation',
		'recession', 'surge', 'soars', 'plunge', 'crash'
	];

	// --- Tracked symbols (watchlist + open positions) ---
	const watchlist = useWatchlist();
	const portfolio = usePortfolio();

	const trackedSymbols = $derived.by<string[]>(() => {
		const wl = (watchlist.data ?? []).map((r) => r.symbol.toUpperCase());
		const pos = (portfolio.data?.positions ?? []).map((p) => p.symbol.toUpperCase());
		return [...new Set([...wl, ...pos])];
	});

	function isBreaking(n: NewsItem): boolean {
		const hay = `${n.headline} ${n.summary ?? ''}`.toLowerCase();
		return BREAKING_KEYWORDS.some((k) => hay.includes(k));
	}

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

	// Fetch general market news, filter to ONLY headlines about YOUR tracked
	// stocks that also match breaking keywords. If you don't track any stocks,
	// the banner collapses entirely (no random market noise).
	const query = createQuery<NewsItem[]>(() => ({
		queryKey: ['market-news', 'breaking', trackedSymbols.join(',')],
		queryFn: async () => {
			const res = await fetch('/api/market-news?limit=50');
			if (!res.ok) return [];
			return (await res.json()) as NewsItem[];
		},
		refetchInterval: 120_000,
		staleTime: 120_000,
		retry: 1
	}));

	// News items about YOUR tracked stocks only (any headline that mentions a
	// symbol you track — no breaking-keyword gate, so the banner shows more
	// often whenever any news hits your tickers).
	const breaking = $derived(
		(query.data ?? [])
			.filter((n) => mentionsTrackedSymbol(n))
			.slice(0, 5)
	);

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

	// Find which tracked symbol the headline mentions (for the badge).
	const matchedSymbol = $derived.by(() => {
		if (!visible) return '';
		const hay = `${visible.headline} ${visible.summary ?? ''} ${visible.related ?? ''}`.toUpperCase();
		return trackedSymbols.find((sym) => hay.includes(sym)) ?? '';
	});
</script>

{#if trackedSymbols.length > 0 && query.data && visible}
	<div
		class="flex items-center gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm"
		role="alert"
	>
		<span class="flex shrink-0 items-center gap-1.5 font-semibold text-red-500">
			<Zap class="h-4 w-4" />
			<span class="hidden sm:inline">{matchedSymbol || 'Breaking'}</span>
		</span>
		<a
			href={visible.url || '#'}
			target="_blank"
			rel="noopener"
			class="min-w-0 flex-1 truncate font-medium text-foreground hover:underline"
			title={visible.headline}
		>
			{visible.headline}
		</a>
		<span class="hidden shrink-0 items-center gap-2 text-xs text-muted-foreground sm:flex">
			<span class="truncate">{visible.source}</span>
			<span>·</span>
			<span class="tabular-nums">{timeAgo(visible.datetime)}</span>
		</span>
		{#if breaking.length > 1}
			<span class="shrink-0 text-xs tabular-nums text-muted-foreground">
				{activeIdx + 1}/{breaking.length}
			</span>
		{/if}
		<button
			type="button"
			onclick={dismiss}
			aria-label="Dismiss breaking news"
			class="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-red-500/10 hover:text-foreground"
		>
			<X class="h-3.5 w-3.5" />
		</button>
	</div>
{/if}
