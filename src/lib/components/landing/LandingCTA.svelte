<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import { Show, SignUpButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';

	const auth = useAuth();
	let clerkFailed = $state(false);
	$effect(() => {
		if (auth.isLoaded) return;
		const timer = setTimeout(() => {
			if (!auth.isLoaded) clerkFailed = true;
		}, 5000);
		return () => clearTimeout(timer);
	});
</script>

<section class="px-6 py-32">
	<div
		use:motionReveal
		class="relative mx-auto max-w-4xl overflow-hidden rounded-3xl border border-[var(--ls-border)] px-8 py-16 text-center sm:px-16"
	>
		<div
			class="pointer-events-none absolute inset-0 -z-10 opacity-40"
			style="background: radial-gradient(circle at 30% 20%, var(--ls-accent), transparent 60%), radial-gradient(circle at 70% 80%, var(--ls-accent-2), transparent 60%);"
		></div>

		<h2 class="font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl">
			Ready to take control of your portfolio?
		</h2>
		<p class="mx-auto mt-4 max-w-xl text-lg text-[var(--ls-text-secondary)]">
			Join ValphaSignet and track every position with the precision you deserve. Free to start, no credit card.
		</p>

		<div class="mt-10 flex justify-center">
			{#if clerkFailed}
				<a href="/signup" class="ls-btn ls-btn-primary">
					Create your free account
					<ArrowRight size={18} />
				</a>
			{:else}
				<Show when="signed-out">
					<SignUpButton class="ls-btn ls-btn-primary">
						Create your free account
						<ArrowRight size={18} />
					</SignUpButton>
					{#snippet fallback()}
						<a href="/dashboard" class="ls-btn ls-btn-primary">
							Open your dashboard
							<ArrowRight size={18} />
						</a>
					{/snippet}
				</Show>
			{/if}
		</div>
	</div>
</section>
