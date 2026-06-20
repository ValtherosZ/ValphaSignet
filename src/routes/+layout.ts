import { browser } from '$app/environment';

export const ssr = true;

if (browser) {
	import('htmx.org');
}
