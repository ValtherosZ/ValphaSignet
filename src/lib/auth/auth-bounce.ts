/**
 * 401-bounce counter for the session-expiry recovery (AuthRecovery.svelte).
 *
 * Counts how many times the browser hit the 401-recovery path within a
 * sliding window. Distinct from /login's own `vs_auth_bounces` counter
 * (which tracks the signed-in-but-redirected SSR cookie race): this one
 * counts app-side 401 escalations, and is reset by /login when the user
 * is genuinely signed out (post-signOut) so a fresh sign-in starts clean.
 */

const KEY = 'vsl-auth-401-bounces';
// 300s: poll-driven 401s arrive on 30–60s cadences — a 120s window let a
// slow zombie session reset below the limit between bounces and loop forever.
const WINDOW_MS = 300_000;

/** Max recovery attempts before the terminal signOut path fires. */
export const AUTH_BOUNCE_LIMIT = 3;

function read(): number[] {
	try {
		const raw = sessionStorage.getItem(KEY);
		const arr = raw ? JSON.parse(raw) : [];
		return Array.isArray(arr) ? arr.filter((t) => typeof t === 'number') : [];
	} catch {
		return [];
	}
}

/**
 * Record a recovery attempt; returns the number of attempts inside the
 * sliding window INCLUDING this one.
 */
export function recordAuth401Bounce(): number {
	const now = Date.now();
	const recent = read().filter((t) => now - t < WINDOW_MS);
	recent.push(now);
	try {
		sessionStorage.setItem(KEY, JSON.stringify(recent));
	} catch {
		// storage blocked — the counter degrades to per-attempt (limit never
		// trips), so recovery still works, just without the terminal path
	}
	return recent.length;
}

/** Clear the counter (called by /login on a genuinely signed-out visit). */
export function resetAuth401Bounces(): void {
	try {
		sessionStorage.removeItem(KEY);
	} catch {
		// best-effort
	}
}
