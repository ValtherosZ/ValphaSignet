/**
 * SSR load guard — race a prefetch against a wall clock so a stalled
 * upstream (Worker cold path, provider hang, socket black hole) can never
 * hold a page's first paint hostage. On timeout the promise REJECTS; every
 * call site already `.catch(() => {})` (or allSettled) so the client query
 * retries from scratch post-hydration.
 *
 * Always abort the underlying fetch too where the loader accepts a signal —
 * this race only stops the WAIT, the request itself may still be in flight.
 */
export function withSsrTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
	let timer: ReturnType<typeof setTimeout>;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`ssr-timeout:${label}`)), ms);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer!)) as Promise<T>;
}
