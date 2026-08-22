/// <reference types="svelte-clerk/env" />

declare global {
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
