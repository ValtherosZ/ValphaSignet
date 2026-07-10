<script lang="ts">
	import { motionReveal } from '$lib/actions/motion-reveal';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Lock from '@lucide/svelte/icons/lock';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import EyeOff from '@lucide/svelte/icons/eye-off';

	const items = [
		{
			icon: ShieldCheck,
			title: 'Secure authentication',
			body: 'Powered by Clerk OAuth — the same security trusted by Fortune 500 companies.'
		},
		{
			icon: Lock,
			title: 'Encrypted at rest',
			body: 'All portfolio data is encrypted with 256-bit AES in Supabase, never exposed to the browser.'
		},
		{
			icon: KeyRound,
			title: 'Your keys, your data',
			body: 'We never ask for brokerage credentials. You enter what you want to track — nothing more.'
		},
		{
			icon: EyeOff,
			title: 'No bank access',
			body: 'ValphaSignet cannot access, move, or touch your money. We are read-only by design.'
		}
	];
</script>

<section class="px-6 py-32">
	<div class="mx-auto max-w-5xl">
		<div
			use:motionReveal
			class="relative overflow-hidden rounded-3xl border border-[var(--ls-border)] px-8 py-14 sm:px-14"
		>
			<!-- Background glow -->
			<div
				class="pointer-events-none absolute inset-0 -z-10 opacity-30"
				style="background: radial-gradient(circle at 20% 0%, var(--ls-accent), transparent 50%), radial-gradient(circle at 80% 100%, var(--ls-accent-3), transparent 50%);"
			></div>

			<div class="mx-auto mb-12 max-w-2xl text-center">
				<div
					class="mb-5 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--ls-accent)]/10"
				>
					<ShieldCheck size={26} class="text-[var(--ls-accent-3)]" />
				</div>
				<h2 class="font-display text-4xl font-bold text-[var(--ls-text)] md:text-5xl">
					Your portfolio, your privacy
				</h2>
				<p class="mt-4 text-lg text-[var(--ls-text-secondary)]">
					Security is not an afterthought — it is the foundation ValphaSignet is built on.
				</p>
			</div>

			<div class="grid gap-6 sm:grid-cols-2">
				{#each items as item, i}
					{@const Icon = item.icon}
					<div
						use:motionReveal={{ delay: i * 100 }}
						class="flex items-start gap-4"
					>
						<span
							class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--ls-accent)]/10 text-[var(--ls-accent-3)]"
						>
							<Icon size={18} />
						</span>
						<div>
							<h3 class="font-display text-base font-semibold text-[var(--ls-text)]">
								{item.title}
							</h3>
							<p class="mt-1 text-sm leading-relaxed text-[var(--ls-text-secondary)]">
								{item.body}
							</p>
						</div>
					</div>
				{/each}
			</div>
		</div>
	</div>
</section>
