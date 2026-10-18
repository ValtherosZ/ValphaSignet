/**
 * Who may see the Device Push (web push) UI in Settings. The card is hidden
 * from everyone else — the frontend surface is owner-only while the backend
 * dispatch stays live for existing subscriptions (2026-10-18: APK hosting +
 * public push card removed; install = PWA add-to-home-screen on both
 * platforms, same as iOS).
 *
 * Hardcoded owner IDs + optional PUBLIC_PUSH_UI_USER_IDS comma-separated
 * extension (inlined at build time) — the hardcode guarantees owner access
 * even if the env var is unset.
 */
const HARDCODED = ['user_3JjIGhSTAL5RZdQMCCc1oJOemGn'];

const fromEnv: string = import.meta.env.PUBLIC_PUSH_UI_USER_IDS ?? '';

export const pushUiAllowlist = new Set(
	[...HARDCODED, ...fromEnv.split(',').map((s) => s.trim())].filter(Boolean)
);
