<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { useUnreadNotifications } from '$lib/queries/notifications.svelte';
	import type { Notification } from '$lib/db/types';

	const query = useUnreadNotifications();

	// Track IDs we've already toasted so we don't re-fire on every poll.
	let seenIds = new Set<string>();
	// First load: seed the set silently so we don't toast a flood of
	// existing unread notifications on mount.
	let seeded = false;

	$effect(() => {
		const items = query.data;
		if (!items) return;

		if (!seeded) {
			// First successful fetch — just seed, don't toast.
			seenIds = new Set(items.map((n) => n.id));
			seeded = true;
			return;
		}

		// Detect new notifications not in the seen set.
		const fresh = items.filter((n) => !seenIds.has(n.id));
		if (fresh.length === 0) return;

		for (const n of fresh) {
			seenIds.add(n.id);
			// Skip big_move type — BigMoveWatcher handles those in real-time
			// to avoid double-popups when the cron also creates a row.
			if (n.type === 'big_move') continue;
			fireToast(n);
		}
	});

	function fireToast(n: Notification): void {
		const title = n.symbol ? `${n.symbol} · ${n.title}` : n.title;
		const isBigMove = n.type === 'big_move';
		const isGain = (n.current_value ?? 0) >= 0;

		if (isBigMove) {
			// Aggressive toast for big moves: colored, longer duration.
			toast[isGain ? 'success' : 'error'](title, {
				description: n.message,
				duration: 8000,
				action: n.action_url ? { label: 'View', onClick: () => goto(n.action_url!) } : undefined
			});
		} else {
			toast(title, {
				description: n.message,
				duration: 6000,
				action: n.action_url ? { label: 'View', onClick: () => goto(n.action_url!) } : undefined
			});
		}
	}
</script>

<!-- Invisible — no markup, just the polling + toast side-effect -->
