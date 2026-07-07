/**
 * Reactive i18n singleton for ValphaSignet — bilingual (EN/TH).
 *
 * Architecture trade-off: module-level `$state` is a *universal* reactive
 * singleton in Svelte 5 (.svelte.ts files), so all components that import
 * `lang` / `setLang` / `t` share the SAME reactive source and re-render
 * together on change.
 *
 * SSR caveat: SvelteKit shares this module across requests server-side, so
 * the language is initialized per-page from `data.lang` (which flows from
 * the cookie via `+layout.server.ts`) on the ROOT layout's mount. The first
 * server render uses 'en' until the client hydrates and calls `initLang()`.
 * For this app that's acceptable because the high-traffic strings being
 * translated (nav, headers, buttons) re-render on the client immediately
 * after mount, and chart routes have SSR disabled anyway.
 *
 * Persistence: cookie (read by hooks.server.ts for SSR) + Clerk
 * unsafeMetadata (syncs across devices when signed in). Anonymous users
 * get cookie-only persistence.
 */
import { browser } from '$app/environment';
import { messages, type Lang } from './translations';

const COOKIE_NAME = 'language';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

let currentLang = $state<Lang>('en');

/** Current language — reactive. Read in `$derived` / templates. */
export function lang(): Lang {
	return currentLang;
}

/**
 * Initialize the runtime language from SSR `data.lang` or cookie. Called
 * once from the root +layout.svelte on mount. Use `setLang()` for user
 * clicks; this is for the initial hydration only.
 */
export function initLang(l: Lang): void {
	currentLang = l;
}

/**
 * Set language reactively + persist. Updates the cookie so the next SSR
 * request renders in the right language. Optionally syncs to Clerk
 * `unsafeMetadata` for cross-device persistence when signed in.
 */
export function setLang(l: Lang, opts: { syncClerk?: boolean } = { syncClerk: true }): void {
	currentLang = l;
	if (browser) {
		document.cookie = `${COOKIE_NAME}=${l}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
		if (opts.syncClerk) {
			void syncToClerk(l);
		}
	}
}

/**
 * Translate a key, with optional {placeholder} substitution.
 * Falls back to English if the key isn't found in the current language,
 * then to the raw key if missing from both.
 */
export function t(key: string, params?: Record<string, string | number>): string {
	const dict = messages[currentLang] ?? messages.en;
	let s = dict[key] ?? messages.en[key] ?? key;
	if (params) {
		for (const [k, v] of Object.entries(params)) {
			s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
		}
	}
	return s;
}

/**
 * Read language from cookie on the client (used during boot before SSR
 * data arrives). Returns null if no cookie is set.
 */
export function readCookieLang(): Lang | null {
	if (!browser) return null;
	const match = document.cookie.match(/(?:^|;\s*)language=([a-z]{2})(?:;|$)/);
	return match ? (match[1] as Lang) : null;
}

/**
 * Best-effort sync to Clerk unsafeMetadata so the preference follows the
 * user across devices. Swallows errors — language preference is a UX
 * nicety, not a critical operation, and shouldn't surface failures.
 *
 * Lazy-imports svelte-clerk to avoid pulling the auth graph into every
 * component that imports `setLang`.
 */
async function syncToClerk(l: Lang): Promise<void> {
	try {
		const { useClerkContext } = await import('svelte-clerk');
		// useClerkContext must be called in a component init — this dynamic
		// import is inside an event handler so we can't call it here. Instead
		// we read window.Clerk if it's been exposed (it is, in dev/prod with
		// the Clerk script loaded).
		const clerk = (window as any).Clerk;
		if (clerk?.user) {
			await clerk.user.update({
				unsafeMetadata: { ...(clerk.user.unsafeMetadata ?? {}), language: l }
			});
		}
	} catch {
		// Silently ignore — cookie persistence is the primary mechanism.
	}
}
