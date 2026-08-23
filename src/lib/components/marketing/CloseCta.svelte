<script lang="ts">
	import { Show, SignUpButton } from 'svelte-clerk';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { motionReveal } from '$lib/actions/motion-reveal';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import MessageSquare from '@lucide/svelte/icons/message-square';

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

	// Env-gated like the Astro marketing site (PUBLIC_CONTACT_LINE_URL).
	const lineUrl =
		(import.meta.env.VITE_LINE_OA_URL as string | undefined) ?? 'https://line.me/R/ti/p/@valphasignet';
	const email = 'hello@valphasignet.xyz';

	/* The three things a first session actually consists of. */
	const steps = [
		'Add what you already hold — symbol, quantity, cost basis.',
		'Arm one rule on the position you check most often.',
		'Pick a channel and see what arrives tomorrow at 08:00.'
	];
</script>

<section class="cta-band">
	<div class="mx-auto max-w-[86rem] px-5 py-20 sm:px-8 lg:py-28">
		<div>
			<div class="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
				<div use:motionReveal>
					<h2 class="max-w-[22ch] text-[2rem] font-semibold leading-[1.1] text-ink sm:text-[2.5rem]">
						Set it up in one sitting. Find out tomorrow morning.
					</h2>
					<p class="mt-5 max-w-[36rem] text-[1.0625rem] leading-relaxed text-ink-2">
						Free covers five positions, three alert rules and the daily briefing — no card, and
						nothing to disconnect if you stop.
					</p>

					<div class="mt-8 flex flex-wrap items-center gap-3">
						{#if clerkFailed}
							<a href="/signup" class="btn btn-primary">Start free <ArrowRight size={15} /></a>
						{:else}
							<Show when="signed-out">
								<SignUpButton class="btn btn-primary">Start free <ArrowRight size={15} /></SignUpButton>
								{#snippet fallback()}
									<a href="/dashboard" class="btn btn-primary">Open dashboard</a>
								{/snippet}
							</Show>
						{/if}
						<a href={lineUrl} target="_blank" rel="noopener" class="btn btn-quiet">
							<MessageSquare size={14} />
							DM on LINE
						</a>
						<a
							href={`mailto:${email}`}
							class="text-[0.875rem] text-ink-3 underline decoration-from-font underline-offset-4 transition-colors hover:text-ink"
						>
							{email}
						</a>
					</div>
				</div>

				<ol class="self-center border-t border-hairline" use:motionReveal={{ delay: 150 }}>
					{#each steps as step, i (step)}
						<li class="flex items-start gap-4 border-b border-hairline py-4">
							<span class="num pt-0.5 text-[0.6875rem] text-ink-3">
								{String(i + 1).padStart(2, '0')}
							</span>
							<span class="text-[0.9375rem] leading-relaxed text-ink-2">{step}</span>
						</li>
					{/each}
				</ol>
			</div>
		</div>
	</div>
</section>
