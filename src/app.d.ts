/// <reference types="svelte-clerk/env" />

declare global {
	namespace App {
		interface Error {
			message: string;
			stack?: string;
		}
		interface Locals {
			/** Detected UI language ('en' | 'th'), from cookie or Accept-Language. */
			lang: 'en' | 'th';
		}
		interface PageData {
			initialState?: unknown;
			/** UI language surfaced to the client (mirrors locals.lang). */
			lang?: 'en' | 'th';
		}
		// eslint-disable-next-line @typescript-eslint/no-empty-object-type
		interface LayoutData {
			/** UI language surfaced from the root layout server load. */
			lang?: 'en' | 'th';
		}
		interface Platform {}
	}
}

export {};
