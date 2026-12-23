<script lang="ts">
	import { browser } from '$app/environment';
	import { fly } from 'svelte/transition';
	import { animate } from 'motion';
	import { createQuery } from '@tanstack/svelte-query';
	import StockLogo from './StockLogo.svelte';
	import { useWatchlist } from '$lib/queries/watchlist.svelte';
	import { usePortfolio } from '$lib/queries/portfolio.svelte';
	import { marketNewsQueryOptions } from '$lib/queries/news';
	import { useNow } from '$lib/time/use-now.svelte';
	import Zap from '@lucide/svelte/icons/zap';
	import X from '@lucide/svelte/icons/x';

	const watchlist = useWatchlist();
	const portfolio = usePortfolio();

	const trackedSymbols = $derived.by<string[]>(() => {
		const wl = (watchlist.data ?? []).map((r) => r.symbol.toUpperCase());
		const pos = (portfolio.data?.positions ?? []).map((p) => p.symbol.toUpperCase());
		return [...new Set([...wl, ...pos])];
	});

	const clock = useNow();

	function timeAgo(ts: number | null | undefined): string {
		if (!ts || !clock.now) return '';
		const secs = Math.floor(clock.now / 1000 - ts);
		if (secs < 60) return 'just now';
		if (secs < 3600) return `${Math.floor(secs / 60)}m ago`;
		if (secs < 86400) return `${Math.floor(secs / 3600)}h ago`;
		return `${Math.floor(secs / 86400)}d ago`;
	}

	// SHARED query with the dashboard's Market News card (same key + cadence
	// via marketNewsQueryOptions(50)) — one fetch, one poll timer, two views.
	// The banner rotates the top 5 breaking headlines; the card slices 6.
	const query = createQuery(() => marketNewsQueryOptions(50));

	// "Breaking" means published in the last day. The first five of the feed
	// went here whatever their age, so a three-day-old story rotated under the
	// "Breaking" label with "3d ago" printed beside it. An item with no
	// publish time cannot be shown to be fresh, so it stays out.
	const BREAKING_WINDOW_MS = 24 * 3_600_000;
	const breaking = $derived.by(() => {
		const now = clock.now;
		if (now === null) return [];
		return (query.data ?? [])
			.filter((n) => typeof n.publishedAt === 'number' && now - n.publishedAt <= BREAKING_WINDOW_MS)
			.slice(0, 5);
	});

	let activeIdx = $state(0);
	const ROTATE_MS = 6000;
	$effect(() => {
		if (breaking.length <= 1) return;
		const t = setInterval(() => {
			activeIdx = (activeIdx + 1) % breaking.length;
		}, ROTATE_MS);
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

	// ─── Motion layer ────────────────────────────────────────────────────────
	// Entrance fly-down, per-swap progress bar (pause on hover), and a light
	// ⚡ micro-loop — all skipped for prefers-reduced-motion users, who get
	// the previous instant-swap behavior. Mirrors motion-reveal.ts conventions.
	const reduce = browser && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

	let bannerEl = $state<HTMLElement | undefined>();
	let zapEl = $state<HTMLElement | undefined>();
	let barEl = $state<HTMLElement | undefined>();
	let barControls: { pause(): void; play(): void } | null = null;

	// Entrance: fade + lift down into place (once, when the banner mounts).
	$effect(() => {
		if (reduce || !bannerEl) return;
		animate(
			bannerEl,
			// @ts-expect-error — `y` transform shorthand, valid at runtime
			{ opacity: [0, 1], y: [-12, 0] },
			{ duration: 0.35, easing: EASE }
		);
	});

	// ⚡ micro-loop — replaces the old animate-pulse with a softer spark.
	$effect(() => {
		if (reduce || !zapEl) return;
		const c = animate(
			zapEl,
			// @ts-expect-error — `scale` transform shorthand, valid at runtime
			{ scale: [1, 1.2, 1] },
			{ duration: 1.8, repeat: Infinity, ease: 'ease-in-out' }
		);
		return () => c.stop();
	});

	// Progress bar: fills over exactly one rotation window; restarts on every
	// swap, pauses while the user hovers so they can finish reading.
	$effect(() => {
		void activeIdx;
		if (reduce || !barEl || breaking.length <= 1) return;
		const c = animate(barEl, { width: ['0%', '100%'] }, { duration: ROTATE_MS / 1000, ease: 'linear' });
		barControls = c;
		return () => {
			c.stop();
			barControls = null;
		};
	});
</script>

{#if query.data && visible}
	<div
		bind:this={bannerEl}
		class="relative flex items-center gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm"
		role="alert"
		onmouseenter={() => barControls?.pause()}
		onmouseleave={() => barControls?.play()}
	>
		<span class="flex shrink-0 items-center gap-1.5 font-semibold text-red-500">
			<span bind:this={zapEl} class="inline-flex">
				<Zap class="h-4 w-4" />
			</span>
			<span class="hidden sm:inline">Breaking</span>
		</span>
		{#key visible.title}
			<a
				href={visible.url || '#'}
				target="_blank"
				rel="noopener"
				class="min-w-0 flex-1 truncate font-medium text-foreground hover:underline"
				title={visible.title}
				in:fly={{ y: 8, duration: reduce ? 0 : 0.25 }}
			>
				{#if matchedSymbol}
					<span class="mr-1.5 inline-flex items-center gap-1 rounded bg-red-500/20 px-1.5 py-0.5 align-middle text-xs font-bold text-red-600">
						<StockLogo symbol={matchedSymbol} size="xs" />
						{matchedSymbol}
					</span>
				{/if}
				{visible.title}
			</a>
		{/key}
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
		{#if !reduce && breaking.length > 1}
			<div aria-hidden="true" class="pointer-events-none absolute inset-x-0 bottom-0 h-0.5 overflow-hidden rounded-b-lg">
				<div bind:this={barEl} class="h-full w-0 bg-red-500/50"></div>
			</div>
		{/if}
	</div>
{/if}
