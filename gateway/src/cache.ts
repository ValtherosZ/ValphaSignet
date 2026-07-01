/**
 * L1 edge cache via the Workers Cache API (`caches.default`).
 *
 * Per-region, transient, very low latency. Sits in front of D1 (L2) so the
 * hot read path (open-market quote polling) rarely touches the database or
 * the single-region D1 primary. Entries are keyed by a synthetic URL so the
 * Cache API can store/resolve them without a real origin.
 */
const CACHE_ORIGIN = 'https://gateway.cache.local';

function keyUrl(key: string): string {
	return `${CACHE_ORIGIN}/${key}`;
}

/** Read a typed value from the L1 cache, or `null` on miss. */
export async function cacheGet<T>(key: string): Promise<T | null> {
	const cached = await caches.default.match(new Request(keyUrl(key)));
	if (!cached || !cached.ok) return null;
	try {
		return (await cached.json()) as T;
	} catch {
		return null;
	}
}

/**
 * Write a value to the L1 cache with a `max-age` (seconds). Swallows errors —
 * L1 is best-effort; a write failure just means the next read misses to L2.
 */
export async function cachePut<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
	try {
		await caches.default.put(
			new Request(keyUrl(key)),
			new Response(JSON.stringify(value), {
				headers: {
					'content-type': 'application/json',
					'cache-control': `public, max-age=${ttlSeconds}`
				}
			})
		);
	} catch {
		/* best-effort */
	}
}

/** Per-symbol L1 quote key. */
export const quoteKey = (symbol: string) => `quote/${symbol.toUpperCase()}`;
