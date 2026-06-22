<script lang="ts">
	import { useAuth } from '$lib/auth/clerk.svelte';
	import { useQueryClient } from '@tanstack/svelte-query';

	// Renders nothing. Lives inside <ClerkProvider> + <QueryClientProvider> in
	// +layout.svelte and is the only safe place to observe Clerk auth state at
	// the root: components rendered above ClerkProvider cannot call useAuth.
	const auth = useAuth();
	const queryClient = useQueryClient();

	let prevUserId: string | null = auth.userId;

	$effect(() => {
		const current = auth.userId;
		if (prevUserId && !current) {
			// Sign-out (or session expiry). Wipe everything — auth-aware queries
			// are keyed by userId, but `clear()` is cheaper than per-key removal
			// and also nukes any non-auth-scoped entries that might reference
			// the previous user's data.
			queryClient.clear();
		}
		prevUserId = current;
	});
</script>
