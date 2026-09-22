<script lang="ts">
	import { page } from '$app/state';
	import { browser } from '$app/environment';
	import { reportDiagnostic } from '$lib/diagnostics';

	// One-time auto-reload on chunk-load failures. After a deploy, a tab left
	// open on the OLD deployment references chunk hashes the new one no longer
	// serves ("Failed to fetch dynamically imported module") — the user sees a
	// bare error/404-ish page forever. A single reload fetches the new HTML +
	// manifest; the sessionStorage guard prevents a reload loop if the NEW
	// deployment is itself broken.
	const RELOADED_FLAG = 'vs_chunk_reload';

	// sessionStorage access throws in some browsers (Safari private mode,
	// storage disabled) — and a throw at component init would crash the ERROR
	// page itself into a render loop. Guard every access; an in-memory flag
	// still prevents multi-reload within this page's lifetime.
	let storageOk = true;
	let reloadedInMemory = false;
	const readReloaded = (): boolean => {
		if (!storageOk) return reloadedInMemory;
		try {
			return sessionStorage.getItem(RELOADED_FLAG) === '1';
		} catch {
			storageOk = false;
			return reloadedInMemory;
		}
	};
	const markReloaded = (): void => {
		reloadedInMemory = true;
		if (!storageOk) return;
		try {
			sessionStorage.setItem(RELOADED_FLAG, '1');
		} catch {
			storageOk = false;
		}
	};

	// True when a previous chunk-failure reload already happened this session
	// (loop guard — never auto-reload twice).
	const reloaded = browser && readReloaded();

	$effect(() => {
		if (!browser) return;
		const message = page.error?.message ?? '';
		const isChunkFailure =
			message.includes('Failed to fetch dynamically imported module') ||
			message.includes('Importing a module script failed') ||
			message.includes('error loading dynamically imported module');
		if (!isChunkFailure || readReloaded()) return;
		markReloaded();
		// Self-report before the reload — deploy-adjacent chunk failures were
		// only visible if the user happened to land on the error page twice.
		reportDiagnostic('chunk-load-failure', `auto-reload after chunk failure: ${message.slice(0, 200)}`);
		location.reload();
	});

	// Report unexpected errors to the BFF so the exact message + stack lands
	// in `vercel logs` (fire-and-forget, best-effort). Same error goes to
	// Sentry (browser-initialized SDK relays via /api/sentry-tunnel) — Sentry
	// dedupes/groups; the BFF POST stays as the ad-block-proof vercel-logs trail.
	$effect(() => {
		if (!browser) return;
		const err = page.error;
		if (!err || page.status === 404) return;
		try {
			import('@sentry/sveltekit').then((Sentry) => {
				Sentry.captureException(err, {
					tags: { route: page.url.pathname },
					extra: { status: page.status }
				});
			});
		} catch {
			/* SDK not initialized (no DSN) — best effort */
		}
		void fetch('/api/client-error', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				message: err.message,
				stack: err.stack,
				location: page.url.href
			}),
			keepalive: true
		}).catch(() => {});
	});

	// Clerk-js load-failure diagnosis: when clerk-js (script from
	// clerk.valphasignet.xyz) is blocked or crashes mid-boot, users see a raw
	// 500 that says nothing actionable. Signatures seen live: the M_ID
	// TypeError from clerk-js's retry handler, network-level blocks
	// (ERR_BLOCKED_BY_CLIENT — ad-blocker/privacy extension), and chunk-load
	// failures on clerk's CDN paths. Give these users a targeted fix card.
	const clerkLoadFailed = $derived.by(() => {
		const message = page.error?.message ?? '';
		const stack = page.error?.stack ?? '';
		const haystack = `${message}\n${stack}`;
		return (
			haystack.includes('M_ID') ||
			haystack.includes('clerk') ||
			haystack.includes('ERR_BLOCKED_BY_CLIENT') ||
			haystack.includes('ERR_NAME_NOT_RESOLVED')
		);
	});

	function reload(): void {
		// Clear the one-time chunk-reload guard so the retry can re-attempt
		// module loading after the user fixes their setup.
		try {
			sessionStorage.removeItem(RELOADED_FLAG);
		} catch {
			/* storage blocked — best effort */
		}
		location.reload();
	}
</script>

<svelte:head>
	<title>{page.status === 404 ? 'Page not found' : 'Something went wrong'} · ValphaSignet</title>
</svelte:head>

<div class="flex min-h-[60vh] flex-col items-center justify-center gap-6 px-4 text-center">
	{#if clerkLoadFailed}
		<!-- Targeted card: clerk-js couldn't boot (extension block or DNS).
		     Raw 500s here sent users in circles during LINE sign-in. -->
		<div class="space-y-2">
			<p class="text-muted-foreground font-mono text-sm tracking-widest uppercase">
				Sign-in couldn't load
			</p>
			<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">Authentication is blocked</h1>
			<p class="text-muted-foreground max-w-md text-sm">
				Your browser blocked the sign-in service (clerk.valphasignet.xyz). Pause your
				ad-blocker / privacy extensions for this site, or switch DNS to
				<strong>1.1.1.1</strong> / <strong>8.8.8.8</strong> if pages fail to load — then retry.
			</p>
		</div>
		<div class="flex gap-3">
			<button
				type="button"
				onclick={reload}
				class="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium transition-colors"
			>
				Retry
			</button>
			<a
				href="/"
				class="border-input hover:bg-accent inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium transition-colors"
			>
				Back to home
			</a>
		</div>
	{:else}
	<div class="space-y-2">
		<p class="text-muted-foreground font-mono text-sm tracking-widest uppercase">
			{page.status === 404 ? '404' : 'Error ' + page.status}
		</p>
		<h1 class="text-3xl font-semibold tracking-tight sm:text-4xl">
			{page.status === 404 ? 'Page not found' : 'Something went wrong'}
		</h1>
		<p class="text-muted-foreground max-w-md text-sm">
			{#if page.status === 404}
				The page you're looking for doesn't exist or may have moved.
			{:else if reloaded}
				A resource failed to load after a recent update — try a hard refresh
				(Ctrl+Shift+R) if this persists.
			{:else}
				{page.error?.message ?? 'An unexpected error occurred.'}
			{/if}
		</p>
	</div>
	<div class="flex gap-3">
		<a
			href="/"
			class="bg-primary text-primary-foreground hover:bg-primary/90 inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium transition-colors"
		>
			Back to home
		</a>
		<a
			href="/login"
			class="border-input hover:bg-accent inline-flex h-9 items-center rounded-lg border px-4 text-sm font-medium transition-colors"
		>
			Go to app
		</a>
	</div>
	{/if}
</div>
