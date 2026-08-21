/**
 * D1-backed daily AI-pipeline counters (INFRA-8).
 *
 * `structuredInsight` (lib/ai.ts) increments `structured_ok` when the
 * LangChain path succeeds and `structured_fallback` when it degrades to the
 * legacy client. A rising fallback ratio = free-tier tool-calling degrading;
 * `alertIfFallbackSpike` logs loudly every 10th fallback of the day so the
 * signal surfaces in `wrangler tail` / future observability instead of the
 * degradation staying silent (the whole point of the fallback contract).
 *
 * All writes are fire-and-forget safe (callers wrap in waitUntil or ignore).
 */
import type { Env } from '../env';

export type AiMetricKey = 'structured_ok' | 'structured_fallback' | 'structured_dead';

function today(): string {
	return new Date().toISOString().slice(0, 10);
}

/** +1 on (key, today). Never throws — metrics must not break insights. */
export async function incrAiMetric(env: Env, key: AiMetricKey): Promise<void> {
	try {
		await env.DB.prepare(
			`INSERT INTO ai_metrics (key, day, count) VALUES (?, ?, 1)
			 ON CONFLICT(key, day) DO UPDATE SET count = count + 1`
		)
			.bind(key, today())
			.run();
	} catch {
		/* table missing / D1 blip — ignore */
	}
}

/** Today's count for a key (0 on error). */
export async function readAiMetric(env: Env, key: AiMetricKey): Promise<number> {
	try {
		const row = await env.DB.prepare('SELECT count FROM ai_metrics WHERE key = ? AND day = ?')
			.bind(key, today())
			.first<{ count: number }>();
		return row?.count ?? 0;
	} catch {
		return 0;
	}
}

/**
 * Log a loud line every 10th fallback of the day (10/20/30…). Kept cheap:
 * only reads D1 on the fallback path, never on success.
 */
export async function alertIfFallbackSpike(env: Env): Promise<void> {
	try {
		const n = await readAiMetric(env, 'structured_fallback');
		if (n > 0 && n % 10 === 0) {
			console.warn(
				`[ai-fallback] ${n} legacy fallbacks today — free-tier tool-calling may be degrading (check model chain)`
			);
		}
	} catch {
		/* ignore */
	}
}
