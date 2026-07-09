<script lang="ts">
	import { Show, SignInButton, SignUpButton } from 'svelte-clerk';
</script>

<nav class="fixed inset-x-0 top-0 z-50">
	<div class="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
		<a href="/" class="group flex items-center gap-3">
			<img src="/logo-square.png" alt="ValphaSignet" class="h-9 w-9 rounded-xl object-cover ring-2 ring-teal-500/30 shadow-[0_0_20px_rgba(20,184,166,0.2)] transition-all duration-300 hover:scale-110 hover:shadow-[0_0_25px_rgba(20,184,166,0.35)]" />
			<span class="font-display text-xl font-bold tracking-tight text-[var(--ls-text)]">
				Valpha<span class="text-gradient-blue">Signet</span>
			</span>
		</a>

		<div class="hidden items-center gap-8 md:flex">
			<a href="#features" class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]">
				Features
			</a>
			<a href="#showcase" class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]">
				Showcase
			</a>
			<a href="/dashboard" class="text-sm text-[var(--ls-text-secondary)] transition-colors hover:text-[var(--ls-text)]">
				Dashboard
			</a>
		</div>

		<div class="flex items-center gap-3">
			<Show when="signed-out">
				<SignInButton class="ls-btn ls-btn-secondary !px-5 !py-2 !text-sm">
					Sign in
				</SignInButton>
				<SignUpButton class="ls-btn ls-btn-primary !px-5 !py-2 !text-sm">
					Get started
				</SignUpButton>
				{#snippet fallback()}
					<a href="/dashboard" class="ls-btn ls-btn-primary !px-5 !py-2 !text-sm">
						Dashboard
					</a>
				{/snippet}
			</Show>
		</div>
	</div>
</nav>
