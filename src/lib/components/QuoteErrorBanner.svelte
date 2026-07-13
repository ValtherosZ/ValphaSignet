<script lang="ts">
	import { createQuery } from '@tanstack/svelte-query';
	import { useAuth } from '$lib/auth/clerk.svelte';
	import AlertTriangle from '@lucide/svelte/icons/alert-triangle';
	import X from '@lucide/svelte/icons/x';

	const auth = useAuth();

	const quoteHealth = createQuery<boolean>(() => ({
		queryKey: ['quote-health'],
		queryFn: async () => {
			if (!auth.isSignedIn) return true;
			const workerUrl = import.meta.env.VITE_WORKER_URL;
			if (!workerUrl) return true;
			try {
				const res = await fetch(`${workerUrl}/healthz`, {
					signal: AbortSignal.timeout(5000)
				});
				return res.ok;
			} catch {
				return false;
			}
		},
		enabled: auth.isSignedIn,
		refetchInterval: 60_000,
		staleTime: 30_000,
		retry: 1
	}));

	let dismissed = $state(false);

	const isDown = $derived(quoteHealth.data === false && !dismissed);
</script>

{#if isDown}
	<div class="flex items-center gap-2 bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 text-sm text-amber-600 dark:text-amber-400">
		<AlertTriangle class="size-4 shrink-0" />
		<span class="flex-1">Live prices may be unavailable — showing last known values.</span>
		<button
			type="button"
			onclick={() => (dismissed = true)}
			class="shrink-0 cursor-pointer rounded p-0.5 hover:bg-amber-500/10"
			aria-label="Dismiss"
		>
			<X class="size-3.5" />
		</button>
	</div>
{/if}
