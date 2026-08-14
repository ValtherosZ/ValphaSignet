<script lang="ts">
	import { Show, SignInButton, SignUpButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import Logo from '$lib/components/Logo.svelte';

	const auth = useAuth();

	// If ClerkJS fails to load (DNS issue), fall back to /login link after 5s
	let clerkFailed = $state(false);
	$effect(() => {
		if (auth.isLoaded) return;
		const timer = setTimeout(() => {
			if (!auth.isLoaded) clerkFailed = true;
		}, 15000);
		return () => clearTimeout(timer);
	});
</script>

<nav class="fixed inset-x-0 top-0 z-50">
	<div class="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
		<Logo size="lg" wordmarkClass="hidden sm:flex" />

		<div class="hidden items-center gap-8 md:flex">
			<a href="#features" class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]">
				Features
			</a>
			<a href="#showcase" class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]">
				Showcase
			</a>
			<a href="#alerts" class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]">
				Alerts
			</a>
			<a href="/dashboard" class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]">
				Dashboard
			</a>
		</div>

		<div class="flex items-center gap-2">
			{#if clerkFailed}
				<!-- ClerkJS failed to load (DNS) — fallback to direct links -->
				<a href="/login" class="ls-btn ls-btn-secondary !px-3 !py-2 !text-sm sm:!px-5">
					Sign in
				</a>
				<a href="/signup" class="ls-btn ls-btn-primary !px-3 !py-2 !text-sm sm:!px-5">
					Get started
				</a>
			{:else}
				<Show when="signed-out">
					<SignInButton class="ls-btn ls-btn-secondary !px-3 !py-2 !text-sm sm:!px-5">
						Sign in
					</SignInButton>
					<SignUpButton class="ls-btn ls-btn-primary !px-3 !py-2 !text-sm sm:!px-5">
						Get started
					</SignUpButton>
					{#snippet fallback()}
						<a href="/dashboard" class="ls-btn ls-btn-primary !px-3 !py-2 !text-sm sm:!px-5">
							Dashboard
						</a>
					{/snippet}
				</Show>
			{/if}
		</div>
	</div>
</nav>
