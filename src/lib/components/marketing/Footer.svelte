<script lang="ts">
	import Logo from '$lib/components/Logo.svelte';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import Mail from '@lucide/svelte/icons/mail';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';

	// Env-gated like the Astro marketing site (PUBLIC_CONTACT_LINE_URL).
	const lineUrl =
		(import.meta.env.VITE_LINE_OA_URL as string | undefined) ?? 'https://line.me/R/ti/p/@valphasignet';
	const email = 'hello@valphasignet.xyz';

	const product = [
		{ href: '#watch', label: 'Watch' },
		{ href: '#detect', label: 'Detect' },
		{ href: '#explain', label: 'Explain' },
		{ href: '#deliver', label: 'Deliver' },
		{ href: '#review', label: 'Review' },
		{ href: '#control', label: 'Control' }
	];
</script>

<footer>
	<div class="mx-auto max-w-[86rem] px-5 sm:px-8">
		<div
			class="grid gap-x-12 gap-y-10 py-12 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,1fr))]"
		>
			<div>
				<Logo size="md" linked={false} />
				<p class="mt-4 max-w-[30rem] text-[0.875rem] leading-relaxed text-ink-2">
					Proactive portfolio intelligence for self-directed investors: tracking, explanation and
					alerts for US stocks, ETFs and crypto — read-only.
				</p>
			</div>

			<nav aria-label="Product">
				<p class="label">Product</p>
				<ul class="mt-3.5 space-y-2">
					{#each product as item (item.href)}
						<li>
							<a
								href={item.href}
								class="text-[0.875rem] text-ink-2 transition-colors hover:text-ink"
							>
								{item.label}
							</a>
						</li>
					{/each}
					<li>
						<a href="#pricing" class="text-[0.875rem] text-ink-2 transition-colors hover:text-ink">
							Pricing
						</a>
					</li>
				</ul>
			</nav>

			<div>
				<p class="label">Contact</p>
				<ul class="mt-3.5 space-y-2">
					<li>
						<a href="/support" class="inline-flex items-center gap-1.5 text-[0.875rem] text-ink-2 transition-colors hover:text-ink">
							<MessageSquare size={13} />
							Support
						</a>
					</li>
					<li>
						<a
							href={lineUrl}
							target="_blank"
							rel="noopener"
							class="inline-flex items-center gap-1.5 text-[0.875rem] text-ink-2 transition-colors hover:text-ink"
						>
							<MessageSquare size={13} />
							DM on LINE
						</a>
					</li>
					<li>
						<a
							href={`mailto:${email}`}
							class="inline-flex items-center gap-1.5 text-[0.875rem] text-ink-2 transition-colors hover:text-ink"
						>
							<Mail size={13} />
							{email}
						</a>
					</li>
					<li>
						<a
							href="/dashboard"
							class="inline-flex items-center gap-1.5 text-[0.875rem] text-ink-2 transition-colors hover:text-ink"
						>
							<ArrowUpRight size={13} />
							Open dashboard
						</a>
					</li>
				</ul>
			</div>
		</div>

		<div
			class="flex flex-col gap-3 border-t border-hairline py-6 sm:flex-row sm:items-baseline sm:justify-between"
		>
			<p class="max-w-[52rem] text-[0.75rem] leading-relaxed text-ink-3">
				Portfolio figures, quotes, alerts and briefings shown on this page are illustrative.
				ValphaSignet is a tracking and notification service, not a broker or an adviser, and nothing
				here is investment advice.
			</p>
			<div class="flex shrink-0 items-center gap-4">
				<a href="/privacy" class="text-[0.75rem] text-ink-3 transition-colors hover:text-ink">
					Privacy
				</a>
				<a href="/terms" class="text-[0.75rem] text-ink-3 transition-colors hover:text-ink">
					Terms
				</a>
				<p class="num text-[0.75rem] text-ink-3">© 2026 ValphaSignet</p>
			</div>
		</div>
	</div>
</footer>
