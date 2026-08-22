<script lang="ts">
	import { onMount } from 'svelte';
	import { Show, SignInButton, SignUpButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { t } from '$lib/i18n';
	import Logo from '$lib/components/Logo.svelte';
	import ThemeToggle from './ThemeToggle.svelte';

	const auth = useAuth();

	// If ClerkJS fails to load, fall back to plain links after 15s.
	let clerkFailed = $state(false);
	$effect(() => {
		if (auth.isLoaded) return;
		const timer = setTimeout(() => {
			if (!auth.isLoaded) clerkFailed = true;
		}, 15000);
		return () => clearTimeout(timer);
	});

	/* Glass fades in only once the page has moved; bare over the hero. */
	let scrolled = $state(false);
	const sync = () => {
		scrolled = window.scrollY > 8;
	};

	/* Sync once on mount: browser scroll restoration / back-forward
	   navigation can land mid-page without ever firing a scroll event. */
	onMount(sync);

	const links = [
		{ href: '#watch', label: 'landing.nav.how' },
		{ href: '#deliver', label: 'landing.nav.delivery' },
		{ href: '#review', label: 'landing.nav.analytics' },
		{ href: '#pricing', label: 'landing.nav.pricing' }
	];
</script>

<svelte:window onscroll={sync} />

<header class="nav-shell sticky top-0 z-50" data-scrolled={scrolled}>
	<div class="mx-auto max-w-[86rem] px-5 sm:px-8">
		<nav aria-label="Primary" class="flex h-16 items-center justify-between gap-4">
			<a href="#top" class="rounded-sm" aria-label="ValphaSignet — top of page">
				<Logo size="sm" linked={false} />
			</a>

			<ul class="hidden items-center gap-7 md:flex">
				{#each links as link (link.href)}
					<li>
						<a
							href={link.href}
							class="rounded-sm text-[0.8125rem] text-ink-2 transition-colors hover:text-ink"
						>
							{$t(link.label)}
						</a>
					</li>
				{/each}
			</ul>

		<div class="flex items-center gap-3">
			<ThemeToggle />
			{#if clerkFailed}
					<a
						href="/login"
						class="hidden rounded-sm text-[0.8125rem] text-ink-2 transition-colors hover:text-ink sm:inline"
					>
						{$t('landing.nav.signIn')}
					</a>
					<a href="/signup" class="btn btn-primary btn-sm">{$t('landing.nav.startFree')}</a>
				{:else}
					<Show when="signed-out">
						<SignInButton class="hidden rounded-sm text-[0.8125rem] text-ink-2 transition-colors hover:text-ink sm:inline">
							{$t('landing.nav.signIn')}
						</SignInButton>
						<SignUpButton class="btn btn-primary btn-sm">{$t('landing.nav.startFree')}</SignUpButton>
						{#snippet fallback()}
							<a href="/dashboard" class="btn btn-primary btn-sm">{$t('landing.nav.dashboard')}</a>
						{/snippet}
					</Show>
				{/if}
			</div>
		</nav>
	</div>
</header>
