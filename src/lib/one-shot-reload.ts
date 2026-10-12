/**
 * One-shot reload guard — "reload the page once, then degrade to a different
 * action" (loop-proof). This pattern was hand-rolled three times (login +
 * signup sso-callbacks, +error.svelte chunk-reload) with different flag
 * names; this is the shared extraction.
 *
 * Storage access is guarded: privacy mode / disabled sessionStorage must
 * never crash the caller — falls back to an in-memory flag (worst case the
 * reload can fire once per page lifetime instead of once per session).
 */
const memoryFlags = new Set<string>();

function hasFlag(key: string): boolean {
	try {
		return sessionStorage.getItem(key) === '1';
	} catch {
		return memoryFlags.has(key);
	}
}

function setFlag(key: string, value: boolean): void {
	try {
		if (value) sessionStorage.setItem(key, '1');
		else sessionStorage.removeItem(key);
	} catch {
		if (value) memoryFlags.add(key);
		else memoryFlags.delete(key);
	}
}

/** True when this session already consumed its one reload for `flagKey`. */
export function hasReloadedOnce(flagKey: string): boolean {
	return hasFlag(flagKey);
}

/** Mark the flag as consumed WITHOUT reloading (pre-report / pre-navigation). */
export function markReloadedOnce(flagKey: string): void {
	setFlag(flagKey, true);
}

/** Clear the flag — a manual retry may re-attempt the reload path. */
export function clearReloadedOnce(flagKey: string): void {
	setFlag(flagKey, false);
}

/** Mark consumed + reload now. Never fires twice per session for `flagKey`. */
export function reloadOnce(flagKey: string): void {
	setFlag(flagKey, true);
	window.location.reload();
}
