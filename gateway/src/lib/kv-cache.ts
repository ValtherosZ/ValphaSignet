/**
 * Generic KV cache helper — best-effort read/write over the API_CACHE binding.
 *
 * All calls are wrapped in `.catch(() => null)` so a KV blip never
 * degrades the request. Values are stored as JSON strings with an
 * `expirationTtl` (≥ 60s, the KV minimum).
 *
 * Callers annotate the response header `x-kv-cache: HIT|MISS` for
 * verification; the header is optional and safe to omit.
 */
import type { Env } from '../env';

const JSON_OPTIONS: { type: string } = { type: 'json' };

export interface KVEntry<T> {
	value: T;
	/** Epoch ms when this entry was written — for diagnostics only. */
	_ts: number;
}

export async function kvGet<T>(env: Env, key: string): Promise<T | null> {
	try {
		const entry = await env.API_CACHE.get<KVEntry<T>>(key, 'json');
		return entry ? entry.value : null;
	} catch {
		return null;
	}
}

export async function kvPut<T>(
	env: Env,
	key: string,
	value: T,
	ttlSec: number
): Promise<void> {
	try {
		await env.API_CACHE.put(key, JSON.stringify({ value, _ts: Date.now() }), {
			expirationTtl: ttlSec
		});
	} catch {
		// best-effort — never fail the request
	}
}

export async function kvDelete(env: Env, key: string): Promise<void> {
	try {
		await env.API_CACHE.delete(key);
	} catch {
		// best-effort
	}
}
