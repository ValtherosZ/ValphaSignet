<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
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

	// High-impact keywords that elevate a generic headline into "breaking".
	// Matched case-insensitively against headline + summary.
	const BREAKING_KEYWORDS = [
		'earnings', 'beats', 'misses', 'guidance',
		'upgrade', 'downgrade', 'target price',
		'merger', 'acquisition', 'deal', 'buyout',
		'fda', 'approval', 'trial',
		'lawsuit', 'settlement', 'probe', 'investigation',
		'fed', 'cpi', 'inflation', 'rate cut', 'rate hike',
		'recession', 'bubble', 'crash', 'plunge', 'surge', 'soars'
	];

	function isBreaking(n: NewsItem): boolean {
		const hay = `${n.headline} ${n.summary ?? ''}`.toLowerCase();
		return BREAKING_KEYWORDS.some((k) => hay.includes(k));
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
		queryKey: ['market-news', 'breaking-banner'],
		queryFn: async () => {
			const res = await fetch('/api/market-news?limit=30');
			if (!res.ok) return [];
			return (await res.json()) as NewsItem[];
		},
		refetchInterval: 120_000,
		staleTime: 120_000,
		retry: 1
	}));

	// Breaking items, newest first, capped at 5 for rotation.
	const breaking = $derived(
		(query.data ?? []).filter(isBreaking).slice(0, 5)
	);

	// Rotate the active headline every 6s when there are multiple items.
	let activeIdx = $state(0);
	$effect(() => {
		if (breaking.length <= 1) return;
		const t = setInterval(() => {
			activeIdx = (activeIdx + 1) % breaking.length;
		}, 6000);
		return () => clearInterval(t);
	});

	// Per-session dismiss: store the headline text so a re-render (e.g. rotation)
	// doesn't re-show it, but a fresh tab/load does.
	const DISMISS_KEY = 'breaking-news-dismissed';
	let dismissedHeadlines = $state<Set<string>>(new Set());
	$effect(() => {
		// Read once on mount; sessionStorage is browser-only.
		try {
			const raw = sessionStorage.getItem(DISMISS_KEY);
			if (raw) dismissedHeadlines = new Set(JSON.parse(raw));
		} catch {}
	});

	function dismiss() {
		// Dismiss ALL current breaking items at once so the banner collapses
		// immediately — not one-at-a-time (which felt like you couldn't close it).
		const next = new Set(dismissedHeadlines);
		for (const n of breaking) next.add(n.headline);
		dismissedHeadlines = next;
		try {
			sessionStorage.setItem(DISMISS_KEY, JSON.stringify([...next]));
		} catch {}
	}

	// The visible item: skip dismissed headlines.
	const visible = $derived(
		breaking.find((n, i) => i >= activeIdx && !dismissedHeadlines.has(n.headline))
			?? breaking.find((n) => !dismissedHeadlines.has(n.headline))
	);
</script>

{#if query.data && visible}
	<div
		class="flex items-center gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm"
		role="alert"
	>
		<span class="flex shrink-0 items-center gap-1.5 font-semibold text-red-500">
			<Zap class="h-4 w-4" />
			<span class="hidden sm:inline">Breaking</span>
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
