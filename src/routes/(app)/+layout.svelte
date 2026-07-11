<script lang="ts">
	import { page } from '$app/state';
	import { UserButton } from 'svelte-clerk';
	import { Button } from '$lib/components/ui/button';
	import { Separator } from '$lib/components/ui/separator';
	import NewTradeDialog from '$lib/components/NewTradeDialog.svelte';
	import NotificationsDropdown from '$lib/components/NotificationsDropdown.svelte';
	import NotificationWatcher from '$lib/components/NotificationWatcher.svelte';
	import BigMoveWatcher from '$lib/components/BigMoveWatcher.svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { initLang, readCookieLang, t } from '$lib/i18n';
	import BarChart3 from '@lucide/svelte/icons/bar-chart-3';
	import Wallet from '@lucide/svelte/icons/wallet';
	import LineChart from '@lucide/svelte/icons/chart-line';
	import History from '@lucide/svelte/icons/history';
	import Star from '@lucide/svelte/icons/star';
	import Calendar from '@lucide/svelte/icons/calendar';
	import Calculator from '@lucide/svelte/icons/calculator';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Newspaper from '@lucide/svelte/icons/newspaper';
	import Settings from '@lucide/svelte/icons/settings';
	import Menu from '@lucide/svelte/icons/menu';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { hotkeys } from '$lib/actions/keymap';
	import * as Command from '$lib/components/ui/command';
	import { createQuery } from '@tanstack/svelte-query';
	import { screenerSearchQueryOptions } from '$lib/queries/screener';

	let { children } = $props();
	let sidebarOpen = $state(false);
	let paletteOpen = $state(false);
	let paletteValue = $state('');
	let debouncedSearch = $state('');

	let debounceTimer: ReturnType<typeof setTimeout> | undefined = undefined;
	$effect(() => {
		clearTimeout(debounceTimer);
		debounceTimer = setTimeout(() => {
			debouncedSearch = paletteValue.trim();
		}, 250);
		return () => clearTimeout(debounceTimer);
	});

	const stockQuery = createQuery(() => ({
		...screenerSearchQueryOptions(debouncedSearch, 8),
		enabled: debouncedSearch.length > 0
	}));

	// Lock body scroll when the mobile sidebar is open to prevent scroll
	// chaining (sidebar + page scrolling together on mobile).
	$effect(() => {
		if (sidebarOpen) {
			document.body.style.overflow = 'hidden';
			return () => {
				document.body.style.overflow = '';
			};
		}
	});

	// Initialize i18n from the persisted cookie on mount. Cookie-only — no SSR
	// data path (the root layout is intentionally untouched to avoid the
	// $props<>() regression). The rune store updates reactively so all t()
	// consumers re-render when setLang() is called from LanguageSwitcher.
	$effect(() => {
		initLang(readCookieLang() ?? 'en');
	});

	const hotkeyTable = {
		'Mod+K': () => (paletteOpen = !paletteOpen),
		Escape: () => (paletteOpen = false)
	};

	type NavItem = { titleKey: string; to: string; icon: typeof BarChart3; section: string };
	type NavSection = { labelKey: string; items: NavItem[] };

	const nav: NavItem[] = [
		{ titleKey: 'nav.dashboard', to: '/dashboard', icon: BarChart3, section: 'main' },
		{ titleKey: 'nav.wallet', to: '/wallet', icon: Wallet, section: 'main' },
		{ titleKey: 'nav.analytics', to: '/analytics', icon: LineChart, section: 'main' },
		{ titleKey: 'nav.watchlist', to: '/watchlist', icon: Star, section: 'main' },
		{ titleKey: 'nav.tradeHistory', to: '/trade-history', icon: History, section: 'main' },
		{ titleKey: 'nav.alerts', to: '/alerts', icon: TriangleAlert, section: 'main' },
		{ titleKey: 'nav.calendar', to: '/calendar', icon: Calendar, section: 'tools' },
		{ titleKey: 'nav.calculator', to: '/calculator', icon: Calculator, section: 'tools' },
		{ titleKey: 'nav.news', to: '/news', icon: Newspaper, section: 'tools' },
		{ titleKey: 'nav.notifications', to: '/notifications', icon: BellRing, section: 'tools' },
		{ titleKey: 'nav.settings', to: '/settings', icon: Settings, section: 'system' }
	];

	const sections: NavSection[] = [
		{ labelKey: 'section.navigation', items: nav.filter((i) => i.section === 'main') },
		{ labelKey: 'section.tools', items: nav.filter((i) => i.section === 'tools') },
		{ labelKey: 'section.system', items: nav.filter((i) => i.section === 'system') }
	];

	function isActive(to: string) {
		return page.url.pathname === to;
	}

	const filteredNav = $derived(
		debouncedSearch
			? nav.filter((i) => $t(i.titleKey).toLowerCase().includes(debouncedSearch.toLowerCase()))
			: nav
	);
</script>

{#snippet sidebarContent()}
	<div class="flex h-full flex-col">
	<!-- Brand -->
		<div class="flex items-center gap-2 px-4 py-3">
			<Logo size="sm" showTagline linked={false} />
			<Button
				variant="ghost"
				size="icon"
				class="ml-auto md:hidden"
				onclick={() => (sidebarOpen = false)}
				aria-label="Close menu"
			>
				<X class="h-5 w-5" />
			</Button>
		</div>
		<!-- Search placeholder -->
		<button
			type="button"
			class="mx-3 mb-2 flex w-auto items-center gap-2 rounded-md border border-input bg-input/30 px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-input/50"
			onclick={() => (paletteOpen = true)}
			aria-label="Open command palette"
		>
			<Search class="h-4 w-4" />
			<span class="flex-1 text-left">{$t('nav.searchPlaceholder')}</span>
			<kbd class="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] font-medium">⌘K</kbd>
		</button>
		<!-- Nav -->
		<nav class="flex-1 overflow-y-auto px-2 py-2">
			{#each sections as section}
				<div class="mb-2">
					<p class="px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
					{$t(section.labelKey)}
				</p>
				{#each section.items as item}
					{@const Icon = item.icon}
				<a
					href={item.to}
					data-sveltekit-preload-data="hover"
					class="flex items-center gap-3 rounded-md px-2 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground
						{isActive(item.to) ? 'bg-accent text-accent-foreground' : 'text-sidebar-foreground/80'}"
				>
						<Icon class="h-4 w-4 shrink-0" />
						<span>{$t(item.titleKey)}</span>
					</a>
				{/each}
				</div>
			{/each}
		</nav>
		<Separator />
		<!-- Footer -->
		<div class="p-3">
			<div class="flex items-center gap-3">
				<UserButton />
				<div class="flex-1 leading-tight">
					<p class="text-sm font-medium">Trader</p>
				</div>
			</div>
		</div>
	</div>
{/snippet}

<div use:hotkeys={hotkeyTable} class="dashboard-theme flex min-h-screen bg-background text-foreground">
	<NotificationWatcher />
	<BigMoveWatcher />
	<!-- Desktop sidebar -->
	<aside class="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar md:block">
		{@render sidebarContent()}
	</aside>

	<!-- Mobile slide-over -->
	{#if sidebarOpen}
		<div class="fixed inset-0 z-50 md:hidden">
			<button
				type="button"
				class="absolute inset-0 bg-black/50"
				onclick={() => (sidebarOpen = false)}
				aria-label="Close menu"
			></button>
			<aside class="absolute left-0 top-0 h-full w-64 border-r border-sidebar-border bg-sidebar shadow-xl">
				{@render sidebarContent()}
			</aside>
		</div>
	{/if}

	<!-- Main column -->
	<div class="flex min-w-0 flex-1 flex-col">
		<header class="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-4 backdrop-blur">
			<Button
				variant="ghost"
				size="icon"
				class="md:hidden"
				onclick={() => (sidebarOpen = true)}
				aria-label="Open menu"
			>
				<Menu class="h-5 w-5" />
			</Button>
		<div class="flex-1"></div>
		<NotificationsDropdown />
		<NewTradeDialog />
		</header>

		<main class="flex-1 overflow-x-hidden p-4 md:p-6">
			{@render children?.()}
		</main>
	</div>

	<Command.Dialog bind:open={paletteOpen} shouldFilter={false} onStateChange={(s) => { paletteValue = s.search; }} title="Command Palette" description="Search stocks or jump to a page…">
		<Command.Input placeholder="Search stocks or navigate…" />
		<Command.List>
			<Command.Empty>No results found.</Command.Empty>
			{#if debouncedSearch && stockQuery.data && stockQuery.data.length > 0}
				<Command.Group heading="Stocks">
					{#each stockQuery.data as r (r.symbol)}
						<Command.LinkItem
							href="/stock/{r.symbol}"
							onSelect={() => { paletteOpen = false; }}
							value={`${r.symbol} ${r.name}`}
						>
							<span class="w-14 shrink-0 font-semibold">{r.symbol}</span>
							<span class="flex-1 truncate text-muted-foreground">{r.name}</span>
							<span class="tabular-nums text-xs text-muted-foreground">${r.price.toFixed(2)}</span>
							{#if r.changePercent}
								<span class="w-12 shrink-0 text-right text-xs font-medium {r.changePercent >= 0 ? 'text-emerald-500' : 'text-red-500'}">
									{r.changePercent >= 0 ? '+' : ''}{r.changePercent.toFixed(1)}%
								</span>
							{/if}
						</Command.LinkItem>
					{/each}
				</Command.Group>
			{/if}
			{#if stockQuery.isPending && debouncedSearch}
				<Command.Group heading="Stocks">
					<div class="px-2 py-1.5 text-sm text-muted-foreground">Searching stocks…</div>
				</Command.Group>
			{/if}
			{#if filteredNav.length > 0}
				<Command.Group heading={$t('section.navigation')}>
					{#each filteredNav as item}
						{@const Icon = item.icon}
						{@const title = $t(item.titleKey)}
						<Command.LinkItem
							href={item.to}
							onSelect={() => (paletteOpen = false)}
							{title}
						>
							<Icon class="h-4 w-4 shrink-0" />
							<span>{title}</span>
							<Command.Shortcut></Command.Shortcut>
						</Command.LinkItem>
					{/each}
				</Command.Group>
			{/if}
			{#if debouncedSearch && filteredNav.length === 0 && !stockQuery.data?.length && !stockQuery.isPending}
				<Command.Group>
					<div class="px-2 py-3 text-center text-sm text-muted-foreground">No results for "{debouncedSearch}"</div>
				</Command.Group>
			{/if}
		</Command.List>
	</Command.Dialog>
</div>
