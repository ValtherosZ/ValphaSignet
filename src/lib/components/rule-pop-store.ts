/**
 * Cross-watcher popup suppression — RuleHitWatcher pops a rule hit instantly
 * from the live quote stream; the server cron lands the durable
 * price_alert row a minute or two later and NotificationWatcher must not
 * toast the same hit twice (the same shape as the big_move skip).
 */
const RECENT_MS = 5 * 60_000;
const popped = new Map<string, number>();

export function markRulePopped(ruleId: string): void {
	popped.set(ruleId, Date.now());
}

export function wasRulePoppedRecently(ruleId: string | null | undefined): boolean {
	if (!ruleId) return false;
	const t = popped.get(ruleId);
	if (!t) return false;
	if (Date.now() - t > RECENT_MS) {
		popped.delete(ruleId);
		return false;
	}
	return true;
}
