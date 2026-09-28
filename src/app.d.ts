/// <reference types="svelte-clerk/env" />

declare global {
	/**
	 * Build-time release identifier (`valphasignet@<full-sha>`), injected by
	 * vite `define` in vite.config.ts from VERCEL_GIT_COMMIT_SHA ('dev'
	 * locally). Used by hooks.client.ts to tag client Sentry events with the
	 * same release as the server (`valphasignet@<full-sha>` in
	 * hooks.server.ts) so client + server events group under one deploy.
	 */
	const __APP_RELEASE__: string;

	namespace App {
		interface Error {
			message: string;
			stack?: string;
		}
		interface PageData {
			initialState?: unknown;
		}
		interface Platform {}
		/** Per-request CSP nonce (generated in hooks.server.ts). */
		interface Locals {
			nonce?: string;
		}
	}
}

export {};
