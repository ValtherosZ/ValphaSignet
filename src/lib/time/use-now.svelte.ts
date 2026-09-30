/**
 * Hydration-stable clock for relative-time renders.
 *
 * `timeAgo`-style helpers must never call `Date.now()` directly in a
 * template: the server renders at T0, the client hydrates at T0+ε, and
 * when a unit boundary (59s → 61s) falls in between the two strings
 * differ → `hydration_mismatch` for every rendered timestamp.
 *
 * `useNow()` returns `null` on the server AND on the client's first
 * (hydration) render — both render the same empty placeholder — then
 * starts ticking post-mount. Consumers render `''` (or a placeholder)
 * while null.
 */
export function useNow(tickMs = 30_000): { now: number | null } {
	let now = $state<number | null>(null);
	$effect(() => {
		now = Date.now();
		const t = setInterval(() => {
			now = Date.now();
		}, tickMs);
		return () => clearInterval(t);
	});
	return {
		get now() {
			return now;
		}
	};
}
