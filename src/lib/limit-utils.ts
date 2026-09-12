/**
 * Tier-limit error helpers — shared safety net for the 403 "Upgrade for
 * more" rejections the BFF API routes return (watchlist / positions /
 * alert rules). Pre-emptive UI gates (UpgradePrompt) are the first line;
 * these catch anything that slips through (race, stale cache, new client).
 */
import { toast } from 'svelte-sonner';

/** True when an API error message is a tier-limit rejection. */
export function isLimitError(message: string): boolean {
	return /upgrade/i.test(message);
}

/** Show a limit 403 as a toast with an Upgrade action → /pricing. */
export function limitToast(message: string): void {
	toast.error(message, {
		action: {
			label: 'Upgrade',
			onClick: () => (window.location.href = '/pricing')
		}
	});
}

/**
 * Resolve a tier limit for the pre-emptive UI gates. The wire format uses
 * `null` = UNLIMITED (investor) — `raw ?? fallback` is WRONG here because it
 * collapses null to the free-tier number, silently re-limiting investor to
 * free quotas. Default only when the data is genuinely missing (undefined:
 * query still loading / response without limits).
 */
export function limitOr(raw: number | null | undefined, fallback: number): number | null {
	return raw === undefined ? fallback : raw;
}
