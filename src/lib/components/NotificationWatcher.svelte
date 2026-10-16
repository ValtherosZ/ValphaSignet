<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { useUnreadNotifications } from '$lib/queries/notifications.svelte';
	import type { Notification } from '$lib/db/types';
	import { wasRulePoppedRecently } from './rule-pop-store';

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
			// Skip rule hits RuleHitWatcher already popped from the live
			// stream (<5 min ago) — the row is still new/unread, just silent.
			if (n.type === 'price_alert' && wasRulePoppedRecently(n.alert_rule_id)) continue;
			fireToast(n);
		}
	});

	function fireToast(n: Notification): void {
		// Mock parity: title carries price + delta when available
		// ("NVDA · 178.42 (+4.21%)"), matching the notification card.
		const parts: string[] = [];
		if (n.symbol) parts.push(n.symbol);
		if (n.current_value !== null)
			parts.push(Number.isInteger(n.current_value) ? String(n.current_value) : n.current_value.toFixed(2));
		if (typeof n.delta_percent === 'number') {
			const pct = n.delta_percent;
			parts.push(`(${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`);
		}
		// Economic/digest alerts have no numeric payload — plain title.
		const title = n.type === 'economic' || parts.length === 0 ? n.title : parts.join(' · ');
		const isBigMove = n.type === 'big_move';
		const isGain = (n.current_value ?? 0) >= 0;

		// Prefer the crisp AI one-liner over the verbose message when present.
		const description = n.insight?.trim() || n.message;

		if (isBigMove) {
			// Aggressive toast for big moves: colored, longer duration.
			toast[isGain ? 'success' : 'error'](title, {
				description,
				duration: 8000,
				action: n.action_url ? { label: 'View', onClick: () => goto(n.action_url!) } : undefined
			});
		} else {
			toast(title, {
				description,
				duration: 6000,
				action: n.action_url ? { label: 'View', onClick: () => goto(n.action_url!) } : undefined
			});
		}
	}
</script>

<!-- Invisible — no markup, just the polling + toast side-effect -->
