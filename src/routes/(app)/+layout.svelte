<script lang="ts">
	import { page } from '$app/state';
	import { fade, fly } from 'svelte/transition';
	// fade kept for the drawer backdrop below; fly for the panel. No page-level
	// crossfade — the {#key pathname} wrapper stacked a fade on top of
	// motionReveal's per-card animation and forced full remounts on same-route
	// param navs (stock symbol switches). Native SvelteKit swaps are smoother.
	import { UserButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { browser } from '$app/environment';
	import { getQueryClient } from '$lib/queries/query-client';
	import { Button } from '$lib/components/ui/button';
	import { Separator } from '$lib/components/ui/separator';
	import NewTradeDialog from '$lib/components/NewTradeDialog.svelte';
	import NotificationsDropdown from '$lib/components/NotificationsDropdown.svelte';
	import NotificationWatcher from '$lib/components/NotificationWatcher.svelte';
	import BigMoveWatcher from '$lib/components/BigMoveWatcher.svelte';
	import EarningsWatcher from '$lib/components/EarningsWatcher.svelte';
	import QuoteErrorBanner from '$lib/components/QuoteErrorBanner.svelte';
	import Logo from '$lib/components/Logo.svelte';
	import { initLang, resolveDefaultLang, t } from '$lib/i18n';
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
	import Crown from '@lucide/svelte/icons/crown';
	import Menu from '@lucide/svelte/icons/menu';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { hotkeys } from '$lib/actions/keymap';
	import * as Dialog from '$lib/components/ui/dialog';
	import HowItWorksDialog from '$lib/components/HowItWorksDialog.svelte';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import { goto } from '$app/navigation';

	let { children } = $props();
	const auth = useAuth();
	let sidebarOpen = $state(false);
	let paletteOpen = $state(false);
	let helpOpen = $state(false);

	// First visit: auto-open the How-it-works dialog once per browser.
	$effect(() => {
		if (!browser) return;
		try {
			if (!localStorage.getItem('howitworks-seen')) {
				localStorage.setItem('howitworks-seen', '1');
				helpOpen = true;
			}
		} catch {}
	});

	// Lock body scroll when the mobile sidebar is open to prevent scroll
	// chaining (sidebar + page scrolling together on mobile).
	// Warm the portfolio data (Option C): the dashboard's heaviest payload
	// fetched once when the app shell mounts for a signed-in user — the
	// TanStack cache on the dashboard page then serves it instantly on nav
	// (same /api/assets endpoint + auth key the portfolio query uses).
	// Fire-and-forget, best-effort: failures are silently ignored (the page
	// query refetches anyway).
	$effect(() => {
		if (auth?.isSignedIn && browser && auth.userId) {
			// Fetch + populate the portfolio query's TanStack cache directly
			// (same key usePortfolio reads) — the dashboard then renders
			// instantly from cache; the query revalidates per staleTime.
			const qc = getQueryClient();
			const key = ['auth', auth.userId, 'portfolio', 'assets'];
			if (!qc.getQueryData(key)) {
				void fetch('/api/assets', { credentials: 'same-origin' })
					.then((r) => (r.ok ? r.json() : null))
					.then((data) => {
						if (data) qc.setQueryData(key, data);
					})
					.catch(() => {});
			}
		}
	});

	$effect(() => {
		if (sidebarOpen) {
			document.body.style.overflow = 'hidden';
			return () => {
				document.body.style.overflow = '';
			};
		}
	});

	// Close the mobile drawer after ANY navigation — without this the new page
	// loaded behind the still-open drawer and required a manual dismiss.
	$effect(() => {
		void page.url.pathname;
		sidebarOpen = false;
	});

	// Initialize i18n from the persisted cookie on mount. Cookie-only — no SSR
	// data path (the root layout is intentionally untouched to avoid the
	// $props<>() regression). The rune store updates reactively so all t()
	// consumers re-render when setLang() is called from LanguageSwitcher.
	$effect(() => {
		initLang(resolveDefaultLang());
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
		<!-- data-sveltekit-preload-code="viewport": every nav destination's code
				chunks fetch when the sidebar scrolls into view — instant first click,
				zero data traffic (code-only prefetch; data still loads per-page). -->
			<nav class="flex-1 overflow-y-auto px-2 py-2" data-sveltekit-preload-code="viewport">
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
					<p class="text-sm font-medium">{$t('nav.role')}</p>
				</div>
			</div>
		</div>
	</div>
{/snippet}

<div use:hotkeys={hotkeyTable} class="dashboard-theme flex min-h-screen bg-background text-foreground">
	<NotificationWatcher />
	<BigMoveWatcher />
	<EarningsWatcher />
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
				transition:fade={{ duration: 150 }}
				onclick={() => (sidebarOpen = false)}
				aria-label="Close menu"
			></button>
			<aside
				class="absolute left-0 top-0 h-full w-64 border-r border-sidebar-border bg-sidebar shadow-xl"
				transition:fly={{ x: -264, duration: 200, opacity: 1 }}
			>
				{@render sidebarContent()}
			</aside>
		</div>
	{/if}

	<!-- Main column -->
	<div class="flex min-w-0 flex-1 flex-col">
		<QuoteErrorBanner />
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
		<Button
			variant="ghost"
			size="icon"
			onclick={() => (helpOpen = true)}
			aria-label="How it works"
			title="How it works"
		>
			<CircleHelp class="h-5 w-5" />
		</Button>
		<NotificationsDropdown />
		<a href="/pricing" data-sveltekit-preload-data="hover">
			<Button size="sm" class="gap-1.5">
				<Crown class="h-4 w-4" />
				<span class="hidden sm:inline">{$t('nav.upgrade')}</span>
			</Button>
		</a>
		<NewTradeDialog />
		</header>

	<main class="mx-auto w-full max-w-[1600px] flex-1 overflow-x-hidden p-4 md:p-6">
		{@render children?.()}
	</main>
	</div>

	<HowItWorksDialog bind:open={helpOpen} />

	<Dialog.Root bind:open={paletteOpen}>
		<Dialog.Content class="top-1/4 max-w-lg translate-y-0 overflow-hidden p-0" showCloseButton={false}>
			<Dialog.Header class="sr-only">
				<Dialog.Title>{$t('palette.title')}</Dialog.Title>
				<Dialog.Description>{$t('palette.hint')}</Dialog.Description>
			</Dialog.Header>
			<div class="border-b p-3">
				<SymbolSearch
					onselect={(r) => { goto(`/stock/${r.symbol}`); paletteOpen = false; }}
					placeholder={$t('nav.searchPlaceholder')}
					limit={8}
				/>
			</div>
			<div class="max-h-[280px] overflow-y-auto p-2">
				<p class="px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
					{$t('section.navigation')}
				</p>
				{#each nav as item}
					{@const Icon = item.icon}
					<a
						href={item.to}
						onclick={() => (paletteOpen = false)}
						data-sveltekit-preload-data="hover"
					class="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground
							{isActive(item.to) ? 'bg-accent text-accent-foreground' : 'text-popover-foreground/70'}"
					>
						<Icon class="h-4 w-4 shrink-0" />
						<span>{$t(item.titleKey)}</span>
					</a>
				{/each}
			</div>
		</Dialog.Content>
	</Dialog.Root>
</div>
