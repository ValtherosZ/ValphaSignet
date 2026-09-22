/**
 * Fire-and-forget client diagnostics — the pre-Sentry evidence channel for
 * failures that vanish silently (no crash → the +error.svelte boundary never
 * fires): gateway circuit-breaker trips, clerk-js boot failures, chunk-load
 * failures. POSTs to the permanent /api/client-error sink so each occurrence
 * surfaces as a `[client-error]` line in `vercel logs`. Once Sentry is live
 * the SDK captures the same events; this channel stays as the
 * ad-blocker-proof trail.
 *
 * Session-throttled per kind — a flapping gateway must not spam the log.
 */

const lastReportAt = new Map<string, number>();
const MIN_GAP_MS = 5 * 60_000;

export function reportDiagnostic(kind: string, message: string, detail?: string): void {
	if (typeof window === 'undefined') return;
	const now = Date.now();
	if (now - (lastReportAt.get(kind) ?? 0) < MIN_GAP_MS) return;
	lastReportAt.set(kind, now);
	void fetch('/api/client-error', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			kind: kind.slice(0, 64),
			message: message.slice(0, 500),
			detail: detail?.slice(0, 300),
			location: window.location.href.slice(0, 300)
		}),
		keepalive: true
	}).catch(() => {});
}
