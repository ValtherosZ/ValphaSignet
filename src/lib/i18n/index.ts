/**
 * Reactive i18n store for ValphaSignet — bilingual (EN/TH).
 *
 * Uses classic Svelte stores (writable/derived) instead of a .svelte.ts
 * universal rune module. The .svelte.ts form caused a Vite 8 chunk-splitting
 * bug that broke the entire app at runtime (undefined Svelte runtime exports).
 * Plain .ts + svelte/store is the most compatible approach.
 *
 * Usage in components:
 *   import { lang, setLang, t, initLang, readCookieLang } from '$lib/i18n';
 *   Template:  {$t('nav.dashboard')}   ← auto-subscribes, re-renders on change
 *   Script:    $lang / lang.set(...)
 *
 * Persistence: cookie (for SSR + anonymous users) + Clerk unsafeMetadata
 * (syncs across devices when signed in).
 */
import { writable, derived } from 'svelte/store';
import { browser } from '$app/environment';
import { messages, type Lang } from './translations';

export { locale, formatCurrency, formatDateShort, formatDateMedium, formatDateLong, formatNumber } from './format';

const COOKIE_NAME = 'language';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

/** Reactive language store. Read via `$lang` in templates/script. */
export const lang = writable<Lang>('en');

/**
 * Initialize the runtime language from a cookie or SSR value. Called
 * once on mount. Use `setLang()` for user clicks.
 */
export function initLang(l: Lang): void {
	lang.set(l);
}

/**
 * Set language reactively + persist. Updates the cookie so subsequent
 * requests/loads pick it up. Optionally syncs to Clerk unsafeMetadata
 * for cross-device persistence when signed in.
 */
export function setLang(l: Lang, opts: { syncClerk?: boolean } = { syncClerk: true }): void {
	lang.set(l);
	if (browser) {
		document.cookie = `${COOKIE_NAME}=${l}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
		if (opts.syncClerk) {
			void syncToClerk(l);
		}
	}
}

/**
 * Derived translate function. Re-evaluates whenever `lang` changes.
 * Usage: {$t('key')} or $t('key', { name: value })
 */
export type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

export const t = derived(lang, ($lang): TranslateFn => translateFn($lang));

/** Non-reactive translate — reads current lang value. Use inside $derived/$effect. */
export function translateFn(l: Lang): TranslateFn {
	return (key: string, params?: Record<string, string | number>): string => {
		const dict = messages[l] ?? messages.en;
		let s = dict[key] ?? messages.en[key] ?? key;
		if (params) {
			for (const [k, v] of Object.entries(params)) {
				s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
			}
		}
		return s;
	};
}

/**
 * Browser-language detection (client only): Thai UI for Thai locales;
 * every other language (en, zh, …) falls back to English — a UI-language
 * choice, never a redirect. Server-side returns null.
 */
export function detectBrowserLang(): Lang | null {
	if (!browser || typeof navigator === 'undefined') return null;
	return navigator.language?.toLowerCase().startsWith('th') ? 'th' : null;
}

/**
 * Resolved default language. ENGLISH-ONLY MODE (user decision): Thai
 * detection is disabled — every visitor gets English regardless of locale.
 * The th.json dictionary, detectBrowserLang(), and the toggle remain in the
 * codebase (dormant) — re-enabling means restoring the line below:
 *   return readCookieLang() ?? detectBrowserLang() ?? 'en';
 */
export function resolveDefaultLang(): Lang {
	return 'en';
}

/**
 * Read language from cookie on the client. Returns null if not set.
 */
export function readCookieLang(): Lang | null {
	if (!browser) return null;
	const match = document.cookie.match(/(?:^|;\s*)language=([a-z]{2})(?:;|$)/);
	return match ? (match[1] as Lang) : null;
}

/**
 * Best-effort sync to Clerk unsafeMetadata for cross-device persistence.
 * Silently ignores errors — language is a UX nicety, not critical.
 */
async function syncToClerk(l: Lang): Promise<void> {
	try {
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
