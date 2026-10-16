<script lang="ts">
	import { toast } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { useAlertRules } from '$lib/queries/alert-rules.svelte';
	import { useQuotes } from '$lib/queries/portfolio.svelte';
	import type { AlertRule } from '$lib/db/types';
	import { markRulePopped } from './rule-pop-store';

	/**
	 * RuleHitWatcher — instant price-rule popups.
	 *
	 * The server path (warm → alert-check, every minute) creates the durable
	 * row + LINE/email, but the popup only reaches the browser on the next
	 * notifications poll — a rule hit lagged ~1-3 minutes behind the live
	 * chart the user was already watching. This watcher evaluates the user's
	 * OWN rules against the same live quote stream (fixed-key batch query,
	 * WS-backed — the BigMoveWatcher pattern) and toasts the hit in ~1-3s.
	 *
	 * The server row still arrives (authoritative record, cooldown claim,
	 * LINE/email); NotificationWatcher suppresses its toast for rules popped
	 * here within the last 5 minutes (rule-pop-store).
	 */
	const rulesQ = useAlertRules();

	const activeRules = $derived(
		(rulesQ.data ?? []).filter(
			(r) =>
				r.is_active &&
				(r.metric === 'price' || r.metric === 'change_percent') &&
				r.channels.includes('in_app')
		)
	);

	const ruleSymbols = $derived([...new Set(activeRules.map((r) => r.symbol.toUpperCase()))].sort());
	const quotesQ = useQuotes(() => ruleSymbols);

	// Client-side cooldown bookkeeping — mirrors rule.cooldown_minutes so the
	// instant popup respects the same re-fire window the server enforces.
	const lastPop = new Map<string, number>();

	function evaluate(
		rule: AlertRule,
		current: number,
		lastEvaluated: number | null
	): boolean {
		switch (rule.operator) {
			case 'gt':
				return current > rule.threshold;
			case 'lt':
				return current < rule.threshold;
			case 'gte':
				return current >= rule.threshold;
			case 'lte':
				return current <= rule.threshold;
			case 'eq':
				return Math.abs(current - rule.threshold) <= Math.max(0.01, Math.abs(rule.threshold) * 0.001);
			case 'crosses_above':
				if (lastEvaluated === null) return false;
				return lastEvaluated <= rule.threshold && current > rule.threshold;
			case 'crosses_below':
				if (lastEvaluated === null) return false;
				return lastEvaluated >= rule.threshold && current < rule.threshold;
			default:
				return false;
		}
	}

	function conditionLabel(rule: AlertRule): string {
		const unit = rule.metric === 'price' ? '$' : '';
		const val = `${unit}${rule.threshold}`;
		switch (rule.operator) {
			case 'gt':
				return `> ${val}`;
			case 'lt':
				return `< ${val}`;
			case 'gte':
				return `≥ ${val}`;
			case 'lte':
				return `≤ ${val}`;
			case 'eq':
				return `= ${val}`;
			case 'crosses_above':
				return `crossed above ${val}`;
			case 'crosses_below':
				return `crossed below ${val}`;
			default:
				return rule.operator;
		}
	}

	$effect(() => {
		const quotes = quotesQ.data;
		if (!quotes || activeRules.length === 0) return;
		const now = Date.now();

		for (const rule of activeRules) {
			const sym = rule.symbol.toUpperCase();
			const q = quotes[sym];
			if (!q) continue;

			const current = rule.metric === 'price' ? q.price : q.changePercent;
			if (typeof current !== 'number') continue;

			// Cache the evaluated value locally so crosses_* work between
			// server syncs (last_evaluated_value updates once a minute).
			if (!evaluate(rule, current, rule.last_evaluated_value)) continue;

			const cooldownMs = Math.max(1, rule.cooldown_minutes) * 60_000;
			const last = lastPop.get(rule.id);
			if (last && now - last < cooldownMs) continue;
			lastPop.set(rule.id, now);
			markRulePopped(rule.id);

			const pct = typeof q.changePercent === 'number' ? q.changePercent : 0;
			const isGain = pct >= 0;
			const title =
				rule.metric === 'price'
					? `${sym} · ${Number.isInteger(current) ? current : current.toFixed(2)}`
					: `${sym} · ${isGain ? '+' : ''}${current.toFixed(2)}%`;
			toast[isGain ? 'success' : 'error'](title, {
				description: `Rule hit — ${rule.metric === 'price' ? 'Price' : '% Change'} ${conditionLabel(rule)}`,
				duration: 6000,
				action: { label: 'View', onClick: () => goto(`/stock/${sym}`) }
			});
		}
	});
</script>

<!-- Invisible — evaluates the user's price rules against live quotes, pops instantly -->
