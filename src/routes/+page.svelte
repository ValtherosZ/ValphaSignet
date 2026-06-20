<script lang="ts">
	import { Show, SignInButton, SignUpButton } from 'svelte-clerk';
</script>

<svelte:head>
	<title>ValphaSignet — Pro Trading Dashboard</title>
	<meta name="description" content="Real-time trading dashboard" />
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-background p-6">
	<div class="w-full max-w-md space-y-6 text-center">
		<h1 class="text-4xl font-bold text-gradient-ogy">ValphaSignet</h1>
		<p class="text-muted-foreground text-sm">
			Pro Trading Dashboard · SvelteKit migration in progress
		</p>

		<Show when="signed-out">
			<div class="flex flex-col gap-3 pt-2">
				<SignInButton class="w-full rounded-md bg-primary px-4 py-2 text-primary-foreground">
					Sign in
				</SignInButton>
				<SignUpButton class="w-full rounded-md border px-4 py-2">
					Sign up
				</SignUpButton>
			</div>
			{#snippet fallback()}
				<a href="/dashboard" class="inline-block rounded-md bg-primary px-4 py-2 text-primary-foreground">
					Go to dashboard
				</a>
			{/snippet}
		</Show>
	</div>
</div>
