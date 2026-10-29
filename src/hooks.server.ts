import * as Sentry from '@sentry/sveltekit';
import { sequence } from '@sveltejs/kit/hooks';
import { withClerkHandler } from 'svelte-clerk/server';
import { env } from '$env/dynamic/private';
import { SENTRY_FALLBACK_DSN } from '$lib/sentry-dsn';

// Server-side Sentry init MUST run at module load (before any request) —
// @sentry/sveltekit's standard SvelteKit setup. Inert without PUBLIC_SENTRY_DSN.
// Note: the previous `initCloudflareSentryHandle` from this package is built
// for Workers runtimes; on Vercel/Node it resolved to a bare init()+resolve()
// wrapper that captured NOTHING — server load/action errors were never reported.
// Public DSN with a build-independent fallback (single source: lib/sentry-dsn)
// — runtime env (Vercel) wins when present.
if (env.PUBLIC_SENTRY_DSN || SENTRY_FALLBACK_DSN) {
	Sentry.init({
		dsn: env.PUBLIC_SENTRY_DSN || SENTRY_FALLBACK_DSN,
		tracesSampleRate: 0.1,
		// Attribute events to the deploy (release) + Vercel stage. System
		// vars Vercel injects per build — absent locally → dev fallback.
		environment: env.VERCEL_ENV ?? 'development',
		release: env.VERCEL_GIT_COMMIT_SHA ? `valphasignet@${env.VERCEL_GIT_COMMIT_SHA}` : undefined,
		initialScope: { tags: { component: 'app-server' } }
	});
}

// Redirect any *.vercel.app deployment URL to the custom domain so users
// never see the raw Vercel deployment hostname in your address bar. Skips
// API routes (server-to-server calls must not redirect), non-GET methods,
// and PREVIEW deployments (PR previews must render on their own URL).
const redirectToCustomDomain: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
	const host = event.url.hostname;
	if (
		host.endsWith('.vercel.app') &&
		env.VERCEL_ENV !== 'preview' &&
		event.request.method === 'GET' &&
		!event.url.pathname.startsWith('/api/') &&
		!event.url.pathname.startsWith('/_/')
	) {
		const dest = `https://www.valphasignet.xyz${event.url.pathname}${event.url.search}`;
		return Response.redirect(dest, 307);
	}
	return resolve(event);
};

const cors: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
	if (event.request.method === 'OPTIONS' && event.url.pathname.startsWith('/api')) {
		return new Response(null, {
			status: 204,
			headers: {
				'Access-Control-Allow-Origin': '*',
				'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
				// SECURITY: never allowlist x-clerk-user-id — it is a spoofable
				// dev-only auth fallback (see lib/server/auth.ts).
				'Access-Control-Allow-Headers': 'Content-Type',
				'Access-Control-Max-Age': '86400',
			},
		});
	}

	const response = await resolve(event);

	if (event.url.pathname.startsWith('/api')) {
		response.headers.set('Access-Control-Allow-Origin', '*');
		response.headers.set('Access-Control-Allow-Headers', 'Content-Type');
		response.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
	}

	return response;
};

const clerkHandler = withClerkHandler();

const withClerkTiming: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
	// Dev-only: secrets (incl. PUBLIC_CLERK_PUBLISHABLE_KEY) are intentionally
	// empty in the local .env, which makes the Clerk handler throw and 500 every
	// route. Skip it in that case so the marketing/landing page can still render
	// for local visual testing. Production has the key set, so this never runs.
	if (import.meta.env.DEV && !import.meta.env.PUBLIC_CLERK_PUBLISHABLE_KEY) {
		// NOTE: sessionId MUST be null (not just userId) — @clerk/shared's
		// resolveAuthState only recognizes a signed-out object when BOTH are
		// null; an undefined sessionId with null userId falls between its
		// branches, returns isSignedIn: undefined, and <Show> throws the
		// "svelte-clerk: Invalid state" 500 on every landing SSR.
		event.locals.auth = () => ({ sessionId: null, userId: null }) as never;
		return resolve(event);
	}

	// Timing logs were added to isolate Clerk-auth vs load-fn vs cold-start
	// latency. Now that the cause is diagnosed, keep them in dev only so they
	// don't fire on every production SSR request.
	if (!import.meta.env.DEV) {
		return clerkHandler({ event, resolve });
	}

	const start = performance.now();

	const wrappedResolve: typeof resolve = async (event) => {
		const clerkMs = performance.now() - start;
		console.log(`[clerk-auth] ${event.url.pathname}: ${clerkMs.toFixed(0)}ms`);
		const resolveStart = performance.now();
		const response = await resolve(event);
		console.log(`[load-fns]  ${event.url.pathname}: ${(performance.now() - resolveStart).toFixed(0)}ms`);
		return response;
	};

	const response = await clerkHandler({ event, resolve: wrappedResolve });
	console.log(`[ssr-total] ${event.url.pathname}: ${(performance.now() - start).toFixed(0)}ms`);
	return response;
};

// Content-Security-Policy — Phase 2: ENFORCING (see docs in AGENTS.md).
// Directive sources verified against the codebase + Clerk's official CSP
// guide (FAPI host, Turnstile challenges.cloudflare.com, *.protect.clerk.com
// abuse protection; style-src 'unsafe-inline' required by Clerk CSS-in-JS;
// script-src 'unsafe-inline' required by SvelteKit's inline hydration data
// script — dropping it needs kit.csp nonce machinery). Violations POST to
// /api/csp-report and surface in vercel logs as [csp].
const CSP = [
	// default-src also lists the Clerk FAPI host: a real [csp] report
	// (2026-10-24, /login) shows clerk.browser.js blocked under default-src
	// — spec-compliant engines take script-src, but legacy/quirky engines
	// (e.g. the LINE in-app browser) fall some loads back to default-src.
	// The host is already trusted for script/connect/frame, so this only
	// covers directives not explicitly listed — no meaningful loosening.
	"default-src 'self' https://clerk.valphasignet.xyz",
	"script-src 'self' 'unsafe-inline' https://clerk.valphasignet.xyz https://challenges.cloudflare.com https://*.protect.clerk.com",
	// script-src-attr: runtime-injected DOM (Clerk's components, e.g. the
	// header UserButton) carries inline event attributes. Most browsers fall
	// back to script-src for the -attr variant, but some evaluate it strictly —
	// real [csp] reports ("script-src-attr blocked: inline" on /dashboard,
	// 2026-09-25) — breaking those components' interactivity. Mirrors
	// script-src's existing 'unsafe-inline'; no net policy loosening.
	"script-src-attr 'unsafe-inline'",
	"style-src 'self' 'unsafe-inline'",
	"img-src 'self' data: https://img.clerk.com https://s3-symbol-logo.tradingview.com",
	"connect-src 'self' https://clerk.valphasignet.xyz https://valphasignet-gateway.napath8899.workers.dev wss://valphasignet-gateway.napath8899.workers.dev https://*.protect.clerk.com",
	"font-src 'self' data:",
	"frame-src https://clerk.valphasignet.xyz https://challenges.cloudflare.com https://*.protect.clerk.com",
	"worker-src 'self' blob:",
	"object-src 'none'",
	"base-uri 'self'",
	"form-action 'self'",
	"frame-ancestors 'none'",
	"report-uri /api/csp-report"
].join('; ');

/**
 * Nonce-soak (INFRA-10): a second, Report-Only policy identical to the
 * enforcing one EXCEPT script-src swaps 'unsafe-inline' for a per-request
 * nonce that is injected into SvelteKit's inline hydration script via
 * transformPageChunk. If the [csp] report stream stays clean, the enforce
 * header can adopt the nonce and drop 'unsafe-inline' (final XSS
 * hardening); if Clerk or anything else still injects nonce-less inline
 * scripts/handlers, the reports tell us before anything breaks.
 */
const cspEnforce: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	const nonce = btoa(String.fromCharCode(...bytes));
	event.locals.nonce = nonce;

	const response = await resolve(event, {
		// Default preloads js + css only. On the landing page ("/") also preload
		// the two variable fonts (Geist, Geist Mono — latin) so text does not
		// reflow when they arrive late (and the hero beams are not measured
		// pre-swap). Other routes (dashboard, auth) keep the default behavior.
		preload: ({ type, path }) =>
			type === 'js' ||
			type === 'css' ||
			(event.url.pathname === '/' &&
				type === 'font' &&
				/\/geist(?:-mono)?-latin-wght-normal[^/]*\.woff2$/.test(path)),
		// `<script>` (no attributes) matches only SvelteKit's inline hydration
		// data script; external scripts carry src/style attributes and pass
		// script-src host checks without a nonce.
		transformPageChunk: ({ html }) => html.replaceAll('<script>', `<script nonce="${nonce}">`)
	});

	const contentType = response.headers.get('content-type') ?? '';
	if (contentType.includes('text/html')) {
		response.headers.set('Content-Security-Policy', CSP);
		const reportOnly = CSP.replace(
			"script-src 'self' 'unsafe-inline' ",
			`script-src 'self' 'nonce-${nonce}' `
		);
		response.headers.set('Content-Security-Policy-Report-Only', reportOnly);
	}
	return response;
};

// sentryHandle() wraps every request so spans/errors on the request path are
// captured; handleErrorWithSentry catches load/action throws (the no-op
// Cloudflare handle previously missed both). Inert without a DSN.
const sentryHandle = Sentry.sentryHandle();

/**
 * XaltherosZ host proxy: requests arriving on ztx.valphasignet.xyz are
 * forwarded verbatim to the wallet-service worker. The subdomain keeps the
 * browser origin inside valphasignet.xyz so the shared Clerk production
 * key (locked to this domain + allowlisted subdomains) unlocks family SSO
 * on the ZTX dashboard too.
 */
const ZTX_HOSTS = new Set(["www.valphasignet.xyz", "valphasignet.xyz", "localhost", "127.0.0.1"]);
const ZTX_UPSTREAM = "https://wallet-service.napath8899.workers.dev";
const ztxProxy: import('@sveltejs/kit').Handle = async ({ event, resolve }) => {
	const host = event.url.hostname;
	const xfHost = event.request.headers.get("x-forwarded-host") ?? "";
	const effectiveHost = xfHost.split(",")[0].trim() || host;
	if (ZTX_HOSTS.has(host) && ZTX_HOSTS.has(effectiveHost)) return resolve(event);
	const target = ZTX_UPSTREAM + event.url.pathname + event.url.search;
	const headers = new Headers(event.request.headers);
	headers.delete("cookie"); // ZTX has no use for the ValphaSignet session cookie
	headers.delete("accept-encoding"); // request identity — undici mangles br/gzip passthrough
	headers.set("x-forwarded-host", effectiveHost || event.url.hostname);
	const upstream = await fetch(target, {
		method: event.request.method,
		headers,
		body: event.request.method === "GET" || event.request.method === "HEAD"
			? undefined
			: event.request.body,
		redirect: "manual",
		// @ts-expect-error -- undici duplex streaming
		duplex: "half"
	}).catch((err) => new Response(`ztx proxy upstream error: ${err?.message ?? err}`, { status: 502 }));
	const outHeaders = new Headers();
	upstream.headers.forEach((value, key) => {
		if (["transfer-encoding", "content-length", "content-encoding"].includes(key)) return;
		outHeaders.set(key, value);
	});
	return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
};

export const handle = sequence(ztxProxy, sentryHandle, redirectToCustomDomain, cors, cspEnforce, withClerkTiming);

export const handleError = Sentry.handleErrorWithSentry();
