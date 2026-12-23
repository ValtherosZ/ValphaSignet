<script lang="ts">
	import { page } from '$app/state';
	import { fade, fly } from 'svelte/transition';
	// fade kept for the drawer backdrop below; fly for the panel. No page-level
	// crossfade — the {#key pathname} wrapper stacked a fade on top of
	// motionReveal's per-card animation and forced full remounts on same-route
	// param navs (stock symbol switches). Native SvelteKit swaps are smoother.
	import { UserButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { clerkBlocked, initClerkBlockDetector } from '$lib/auth/clerk-blocked.svelte';
	import { browser } from '$app/environment';
	import { reportDiagnostic } from '$lib/diagnostics';
	import { getQueryClient } from '$lib/queries/query-client';
	import { Button } from '$lib/components/ui/button';
	import { Separator } from '$lib/components/ui/separator';
	import NewTradeDialog from '$lib/components/NewTradeDialog.svelte';
	import NotificationsDropdown from '$lib/components/NotificationsDropdown.svelte';
	import NotificationWatcher from '$lib/components/NotificationWatcher.svelte';
	import RuleHitWatcher from '$lib/components/RuleHitWatcher.svelte';
	import BigMoveWatcher from '$lib/components/BigMoveWatcher.svelte';
	import EarningsWatcher from '$lib/components/EarningsWatcher.svelte';
	import QuoteErrorBanner from '$lib/components/QuoteErrorBanner.svelte';
	import Logo from '$lib/components/Logo.svelte';
	import WelcomeSplash from '$lib/components/WelcomeSplash.svelte';
	import { initLang, resolveDefaultLang, t } from '$lib/i18n';
	import { useSubscription } from '$lib/queries/subscription.svelte';
	import { isCapacitorNative } from '$lib/push/web-push';
	import BarChart3 from '@lucide/svelte/icons/bar-chart-3';
	import Wallet from '@lucide/svelte/icons/wallet';
	import Landmark from '@lucide/svelte/icons/landmark';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import LineChart from '@lucide/svelte/icons/chart-line';
	import History from '@lucide/svelte/icons/history';
	import Star from '@lucide/svelte/icons/star';
	import Calendar from '@lucide/svelte/icons/calendar';
	import Calculator from '@lucide/svelte/icons/calculator';
	import BellRing from '@lucide/svelte/icons/bell-ring';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Newspaper from '@lucide/svelte/icons/newspaper';
	import Settings from '@lucide/svelte/icons/settings';
	import CircleHelp from '@lucide/svelte/icons/circle-help';
	import Crown from '@lucide/svelte/icons/crown';
	import Menu from '@lucide/svelte/icons/menu';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import { hotkeys } from '$lib/actions/keymap';
	import * as Dialog from '$lib/components/ui/dialog';
	import SymbolSearch from '$lib/components/SymbolSearch.svelte';
	import ChatWidget from '$lib/components/ChatWidget.svelte';
	import ReportProblemDialog from '$lib/components/ReportProblemDialog.svelte';
	import { goto } from '$app/navigation';

	let { data, children } = $props();

	// Header brand tagline shows the signed-in user's plan (fail-open 'free'
	// on the server). Product names stay English in both locales, matching
	// the pricing page's tier labels.
	const planLabel = $derived(
		data.tier === 'investor' ? 'Investor' : data.tier === 'premium' ? 'Premium' : 'Free'
	);

	// ─── APK = Premium perk (2026-10) ────────────────────────────────
	// Native shell gate (free blocked; premium/investor pass). SSR tier
	// (data.tier) decides instantly — when it already says premium+ there
	// is zero gate flash. When SSR fail-opened to 'free' (slow Supabase
	// read) the client subscription query confirms before blocking, and
	// query errors fail OPEN — a flaky network must never lock a real
	// member out. /pricing always passes so checkout works in the shell.
	const onPricing = $derived(page.url.pathname.startsWith('/pricing'));
	const subscription = useSubscription();
	const tier = $derived(subscription.data?.status ?? data.tier);
	const tierPasses = $derived(tier === 'premium' || tier === 'investor');
	const tierResolving = $derived(subscription.isPending && !tierPasses);
	const nativeTierPending = $derived(isCapacitorNative() && !onPricing && tierResolving);
	const nativeTierBlocked = $derived(
		isCapacitorNative() && !onPricing && !tierResolving && !subscription.isError && !tierPasses
	);

	const auth = useAuth();
	let sidebarOpen = $state(false);
	let paletteOpen = $state(false);
	let reportOpen = $state(false);

	// ---- Auth boot guard ----------------------------------------------------
	// The (app) group's server layout already 307s unauthenticated requests
	// to /login — but the CLIENT had no equivalent for two slow-boot states:
	//   1. clerk-js not loaded yet (isLoaded false, e.g. slow/blocked CDN):
	//      the shell rendered with every query disabled — an INDEFINITE
	//      skeleton, broken only by a manual reload (the reported bug). Now:
	//      a minimal connecting shell, upgrading to a recovery card at 15s
	//      (mirrors /login + /sso-callback) + reportDiagnostic so blocked
	//      boots land in the [client-error] evidence net.
	//   2. loaded but signed out (client-side sign-out / server-race landing):
	//      explicit goto('/login') instead of waiting for the next navigation
	//      to hit the server guard.
	// `mounted` keeps the first client render identical to SSR (the server
	// guard already proved this user authed) — the gate applies one tick
	// after hydration, so there is no hydration mismatch.
	let mounted = $state(false);
	let bootTimedOut = $state(false);
	$effect(() => {
		mounted = true;
		// Global clerk-js kill-signature trap (M_ID TypeError /
		// ERR_BLOCKED_BY_CLIENT): flips `clerkBlocked` → banner below. Catches
		// the mid-session extension kill the 15s boot timeout can't see.
		if (browser) initClerkBlockDetector();
	});
	// SSR-proof fast path: this load only rendered because the (app) server
	// layout authenticated the request (serverAuthed). While clerk-js is
	// still booting there is no need to replace the SSR'd dashboard with the
	// connecting shell — the first-login "loading page takes over the
	// dashboard" flash. The 15s bootTimedOut recovery card below still
	// covers a genuinely dead/blocked clerk-js (serverAuthed or not).
	const serverAuthed = $derived(data.serverAuthed === true);
	const showBootGate = $derived(
		browser && mounted && !bootTimedOut && !serverAuthed && (!auth.isLoaded || !auth.isSignedIn)
	);
	$effect(() => {
		if (!browser || auth.isLoaded) return;
		const timer = setTimeout(() => {
			if (!auth.isLoaded) {
				bootTimedOut = true;
				reportDiagnostic('clerk-load-failed', 'app-shell boot timeout: clerk-js not loaded within 15s');
			}
		}, 15_000);
		return () => clearTimeout(timer);
	});
	$effect(() => {
		if (!browser || !auth.isLoaded || auth.isSignedIn) return;
		if (!serverAuthed) {
			void goto('/login', { replaceState: true });
			return;
		}
		// Server authenticated this load but clerk-js reports signed-out —
		// the OAuth first-login client-session race. Give clerk-js a 2s
		// grace to land the session (it typically flips to signed-in
		// mid-boot), re-check once, then bounce. Without the grace this
		// effect + the server 307 ping-pong /dashboard ↔ /login until
		// clerk-js settles (the "loading page pops up and never clears").
		const timer = setTimeout(() => {
			if (auth.isLoaded && !auth.isSignedIn) {
				void goto('/login', { replaceState: true });
			}
		}, 2_000);
		return () => clearTimeout(timer);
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
		{ titleKey: 'nav.accountBalance', to: '/account-balance', icon: Landmark, section: 'main' },
		{ titleKey: 'nav.analytics', to: '/analytics', icon: LineChart, section: 'main' },
		{ titleKey: 'nav.watchlist', to: '/watchlist', icon: Star, section: 'main' },
		{ titleKey: 'nav.tradeHistory', to: '/trade-history', icon: History, section: 'main' },
		{ titleKey: 'nav.alerts', to: '/alerts', icon: TriangleAlert, section: 'main' },
		{ titleKey: 'nav.calendar', to: '/calendar', icon: Calendar, section: 'tools' },
		{ titleKey: 'nav.calculator', to: '/calculator', icon: Calculator, section: 'tools' },
		{ titleKey: 'nav.news', to: '/news', icon: Newspaper, section: 'tools' },
		{ titleKey: 'nav.notifications', to: '/notifications', icon: BellRing, section: 'tools' },
		{ titleKey: 'nav.faq', to: '/support', icon: BookOpen, section: 'system' },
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
			<Logo size="sm" showTagline tagline={planLabel} linked={false} animate />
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
		<!-- data-sveltekit-preload-code="hover": nav destinations' code chunks
				fetch on hover/tap (was "viewport" — that pulled every visible
				destination's chunks on first paint). Instant navigation on the
				second thought that usually precedes a click; code-only, data
				still loads per-page. -->
			<nav class="flex-1 overflow-y-auto px-2 py-2" data-sveltekit-preload-code="hover">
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
		<!-- Report a problem — styled as a nav row but opens the popup
		     (POST /api/support), not a route. Inside the shared snippet so
		     the desktop sidebar AND the mobile drawer both get it. -->
		<div class="px-2 pb-2">
			<button
				type="button"
				onclick={() => (reportOpen = true)}
				class="flex w-full items-center gap-3 rounded-md px-2 py-2 text-sm font-medium text-sidebar-foreground/80 transition-colors hover:bg-accent hover:text-accent-foreground"
			>
				<CircleHelp class="h-4 w-4 shrink-0" />
				<span>{$t('nav.reportProblem')}</span>
			</button>
		</div>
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

{#if bootTimedOut}
	<!-- Recovery card: clerk-js never booted (extension block / DNS). Same
	     guidance as /login's card — never strand the user on dead skeletons. -->
	<div class="flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center">
		<Logo size="xl" linked={false} />
		<div class="space-y-2">
			<h1 class="text-2xl font-semibold tracking-tight">Couldn't reach the sign-in service</h1>
			<p class="max-w-md text-sm text-muted-foreground">
				The app is loaded but the authentication service didn't respond. This is usually an
				ad-blocker/privacy extension or a DNS issue. Pause extensions for this site, or switch
				DNS to <strong>1.1.1.1</strong> / <strong>8.8.8.8</strong>, then retry.
			</p>
		</div>
		<button
			type="button"
			onclick={() => location.reload()}
			class="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium transition-colors"
		>
			Retry
		</button>
	</div>
{:else if showBootGate}
	<!-- Connecting shell: clerk-js still booting (or session landing after the
	     OAuth race). Brief by design — upgrades to the real shell the moment
	     auth resolves, or to the recovery card after 15s. xl logo + bar width
	     balanced to ~⅔ of the lockup so the line doesn't read lopsided under
	     the (previously 36px) mark; mirrors the app.html splash. -->
	<div class="dashboard-theme flex min-h-screen flex-col items-center justify-center gap-6 bg-background text-foreground">
		<Logo size="xl" linked={false} />
		<div class="h-1 w-40 overflow-hidden rounded-full bg-muted">
			<div class="vs-loading-bar h-full w-1/3 rounded-full bg-primary"></div>
		</div>
	</div>
{:else if nativeTierPending}
	<!-- Android shell: subscription status resolving — same splash so the app
	     never flashes the full shell (or the gate) before the tier is known. -->
	<div class="dashboard-theme flex min-h-screen flex-col items-center justify-center gap-6 bg-background text-foreground">
		<Logo size="xl" linked={false} />
		<div class="h-1 w-40 overflow-hidden rounded-full bg-muted">
			<div class="vs-loading-bar h-full w-1/3 rounded-full bg-primary"></div>
		</div>
	</div>
{:else if nativeTierBlocked}
	<!-- APK = Premium perk (2026-10): free members see the upgrade card
	     instead of the app; premium/investor pass. Browsers are NEVER
	     gated; /pricing passes through so checkout works inside the shell.
	     Fail-open on status-fetch errors — a flaky network must not lock a
	     real member out. -->
	<div class="dashboard-theme flex min-h-screen flex-col items-center justify-center gap-6 bg-background px-6 text-foreground">
		<div class="flex size-16 items-center justify-center rounded-2xl bg-amber-500/15">
			<Crown class="size-8 text-amber-500" />
		</div>
		<div class="max-w-md space-y-2 text-center">
			<h1 class="text-xl font-semibold">ValphaSignet Mobile is a Premium perk</h1>
			<p class="text-sm text-muted-foreground">
				The Android app — with native push notifications — is part of the Premium plan and above.
				Everything stays available in your browser, or upgrade to unlock the app.
			</p>
		</div>
		<ul class="max-w-md space-y-1.5 text-sm text-muted-foreground">
			<li>• 5–10 alerts per rule per day (LINE · Telegram · Email · Push)</li>
			<li>• Android app with native notifications</li>
			<li>• More positions &amp; watchlist slots</li>
		</ul>
		<div class="flex flex-col items-center gap-3">
			<Button onclick={() => goto('/pricing')} class="gap-2">
				<Crown class="size-4" />
				Upgrade to Premium
			</Button>
			<span class="text-xs text-muted-foreground">
				You can keep using valphasignet.xyz in any browser meanwhile.
			</span>
		</div>
	</div>
{:else}
<div use:hotkeys={hotkeyTable} class="dashboard-theme flex min-h-screen bg-background text-foreground">
	<!-- First-login welcome splash (per-device one-shot; self-managing —
			renders nothing unless this device's flag is unset). -->
	<WelcomeSplash />
	<NotificationWatcher />
	<BigMoveWatcher />
	<RuleHitWatcher />
	<EarningsWatcher />
	<!-- Desktop sidebar — sticky + viewport height so the nav stays pinned
	     while pages scroll under it; long nav lists scroll internally (the
	     nav element is already overflow-y-auto). -->
	<aside class="hidden w-64 shrink-0 border-r border-sidebar-border bg-sidebar md:sticky md:top-0 md:block md:h-dvh">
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
		<!-- clerk-js killed mid-session (extension/VPN/DNS block): the shell is
		     alive but every authed data query is dead with no error surface.
		     Detected via the global signature trap — same guidance as the boot
		     timeout card below, but shown the instant the signature fires. -->
		{#if clerkBlocked.value && auth.isSignedIn}
			<div
				class="flex items-center gap-2 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-600 dark:text-amber-400"
				role="alert"
			>
				<span class="inline-block size-2 shrink-0 animate-pulse rounded-full bg-amber-500"></span>
				<span class="flex-1">
					Your browser is blocking the sign-in service — live data can't load. Pause
					ad-blocker/privacy extensions (or your VPN/DNS filter) for this site, then retry.
				</span>
				<button
					type="button"
					onclick={() => location.reload()}
					class="border-input hover:bg-accent shrink-0 rounded-lg border px-3 py-1 text-xs font-medium"
				>
					Retry
				</button>
			</div>
		{/if}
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
		<!-- Only for the Free plan: paying users were shown an Upgrade button. -->
		{#if !tierPasses}
			<a href="/pricing" data-sveltekit-preload-data="hover">
				<Button size="sm" class="gap-1.5">
					<Crown class="h-4 w-4" />
					<span class="hidden sm:inline">{$t('nav.upgrade')}</span>
				</Button>
			</a>
		{/if}
		<NewTradeDialog />
		</header>

	<main class="mx-auto w-full max-w-[1600px] flex-1 overflow-x-hidden p-4 md:p-6">
		{@render children?.()}
	</main>
	</div>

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
				trackable={true}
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

	<!-- Floating AI Chat — draggable bubble on every app page -->
	<ChatWidget />

	<!-- In-app problem report — opened from the sidebar nav button -->
	<ReportProblemDialog bind:open={reportOpen} />
</div>
{/if}

<style>
	/* Indeterminate loader for the boot-gate connecting shell — the bar
	   physically traverses the track (animate-pulse only fades in place and
	   read as a frozen line). Client-side only by construction: the gate
	   renders after the `mounted` flag flips post-hydration, so the animation
	   starts with the element. Progress feedback, not decoration — kept on
	   for prefers-reduced-motion (a static line looks broken). */
	.vs-loading-bar {
		animation: vs-loading-slide 1.1s ease-in-out infinite;
	}
	@keyframes vs-loading-slide {
		from {
			transform: translateX(-120%);
		}
		to {
			transform: translateX(420%);
		}
	}
</style>
