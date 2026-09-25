/**
 * clerk-js runtime-failure detector.
 *
 * The +error.svelte boundary and the (app) boot gate catch clerk-js failures
 * at PAGE level (a thrown error page, or a 15s boot timeout). But the most
 * confusing failure mode is a MID-SESSION kill: the shell already rendered
 * (SSR-validated session), then an ad-blocker/privacy extension or VPN/DNS
 * filter breaks clerk-js at runtime — signature: `M_ID` TypeError in a 200.js
 * chunk (clerk-js's retry handler reading a window that never got injected)
 * or network-level blocks (`ERR_BLOCKED_BY_CLIENT`, `ERR_NAME_NOT_RESOLVED`
 * on clerk hosts). The dashboard then hangs on "Loading live prices…"
 * forever with zero actionable output (2026-09-25 incident).
 *
 * This module traps `error` + `unhandledrejection` globally, matches the
 * known signatures, and exposes a reactive flag the app shell renders as a
 * "your browser is blocking the sign-in service" banner.
 *
 * Deliberately STRICT: only strings that uniquely identify clerk-js kills.
 * A bare "clerk" substring would false-positive on unrelated errors.
 */
import { reportDiagnostic } from '$lib/diagnostics';

/** Reactive box — read `.value` inside effects/templates for reactivity. */
export const clerkBlocked = $state({ value: false });

let installed = false;

const SIGNATURES = [
	'M_ID', // clerk-js retry handler reading a blocked window
	'ERR_BLOCKED_BY_CLIENT', // extension aborted the request
	'ERR_NAME_NOT_RESOLVED', // DNS filter ate the clerk host
	'clerk.valphasignet.xyz' // failures naming the clerk FAPI origin
] as const;

function matches(s: string): boolean {
	return SIGNATURES.some((sig) => s.includes(sig));
}

/** Install the global listeners. Idempotent; no-op during SSR. */
export function initClerkBlockDetector(): void {
	if (installed || typeof window === 'undefined') return;
	installed = true;

	const trip = (source: string): void => {
		if (clerkBlocked.value) return;
		clerkBlocked.value = true;
		// Surfaces as a [client-error] line in vercel logs (throttled 5/min/kind).
		reportDiagnostic('clerk-js-blocked', `clerk-js runtime failure detected via ${source}`);
	};

	const check = (s: unknown, source: string): void => {
		if (typeof s !== 'string' || s.length === 0) return;
		if (matches(s)) trip(source);
	};

	// Capture phase so blocked <script> loads (Event, not ErrorEvent) are seen too.
	window.addEventListener(
		'error',
		(ev) => {
			const e = ev as ErrorEvent;
			check(`${e.message ?? ''} ${e.filename ?? ''}`, 'window.error');
			check(e.error?.stack ?? '', 'window.error.stack');
		},
		true
	);

	window.addEventListener('unhandledrejection', (ev) => {
		const r = (ev as PromiseRejectionEvent).reason;
		check(`${r?.message ?? ''} ${r?.stack ?? ''}`, 'unhandledrejection');
	});
}
