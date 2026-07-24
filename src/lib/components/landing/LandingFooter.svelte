<script lang="ts">
	import Logo from '$lib/components/Logo.svelte';

	const year = new Date().getFullYear();

	const columns = [
		{
			heading: 'Product',
			links: [
				{ label: 'Dashboard', href: '/dashboard' },
				{ label: 'Analytics', href: '/analytics' },
				{ label: 'Watchlist', href: '/watchlist' },
				{ label: 'Trade History', href: '/trade-history' },
				{ label: 'News', href: '/news' }
			]
		},
		{
			heading: 'Tools',
			links: [
				{ label: 'Alerts', href: '/alerts' },
				{ label: 'Calendar', href: '/calendar' },
				{ label: 'Calculator', href: '/calculator' },
				{ label: 'Wallet', href: '/wallet' },
				{ label: 'Notifications', href: '/notifications' }
			]
		}
	];
</script>

<footer class="border-t border-[var(--ls-border)] px-6 py-14">
	<div class="mx-auto max-w-6xl">
		<div class="grid gap-10 md:grid-cols-[1.5fr_1fr_1fr]">
			<div>
				<Logo size="md" />
				<p class="mt-4 max-w-xs text-sm text-[var(--ls-text-secondary)]">
					Precision portfolio tracking for traders who refuse to miss a tick.
				</p>
			</div>

			{#each columns as column}
				<div>
					<h4 class="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--ls-text-muted)]">
						{column.heading}
					</h4>
					<ul class="mt-4 space-y-3">
						{#each column.links as link}
							<li>
								<a
									href={link.href}
									class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]"
								>
									{link.label}
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</div>

		<div class="mt-12 flex flex-col items-center justify-between gap-4 border-t border-[var(--ls-border)] pt-6 sm:flex-row">
			<p class="text-xs text-[var(--ls-text-muted)]">
				© {year} ValphaSignet. All rights reserved.
			</p>
			<p class="text-xs text-[var(--ls-text-muted)]">
				Secured by Clerk OAuth · Read-only · No bank access · Not financial advice
			</p>
		</div>
	</div>
</footer>
