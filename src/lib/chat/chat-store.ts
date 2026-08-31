import { writable } from 'svelte/store';
import { browser } from '$app/environment';

/**
 * Cross-component chat state (plain .ts + svelte/store — the repo avoids
 * .svelte.ts modules after the Vite 8 chunk-splitting bug, see i18n/index.ts).
 *
 * `chatHistoryVersion` is a monotonically increasing counter: bumping it tells
 * any open ChatPanel to wipe its in-memory transcript (Settings "Clear history"
 * and the widget's fresh-each-open mode both go through here). Panels ignore
 * the initial 0 so mounting never clears a restored history.
 */
export const chatHistoryVersion = writable(0);

export interface ChatPrefs {
	/** When true, opening the chat widget starts a brand-new conversation. */
	freshEachOpen: boolean;
}

export function historyKey(userId: string): string {
	return `vsl-chat-${userId}`;
}

export function prefsKey(userId: string): string {
	return `vsl-chat-prefs-${userId}`;
}

export function readChatPrefs(userId: string | null | undefined): ChatPrefs {
	if (!browser || !userId) return { freshEachOpen: false };
	try {
		const raw = localStorage.getItem(prefsKey(userId));
		if (raw) return { freshEachOpen: !!JSON.parse(raw).freshEachOpen };
	} catch {
		/* corrupted prefs — defaults */
	}
	return { freshEachOpen: false };
}

export function saveChatPrefs(userId: string, prefs: ChatPrefs): void {
	if (!browser) return;
	try {
		localStorage.setItem(prefsKey(userId), JSON.stringify(prefs));
	} catch {
		/* storage full/blocked — non-fatal */
	}
}

/** Wipe the saved transcript and notify every open panel. */
export function clearChatHistory(userId: string | null | undefined): void {
	if (browser && userId) {
		try {
			localStorage.removeItem(historyKey(userId));
		} catch {
			/* ignore */
		}
	}
	chatHistoryVersion.update((v) => v + 1);
}
