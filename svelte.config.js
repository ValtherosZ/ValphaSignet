import adapter from '@sveltejs/adapter-vercel';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({ regions: ['sin1'], runtime: 'nodejs22.x' }),
		paths: {
			// Absolute asset URLs: SSR emits /_app/... hrefs that match
			// Vite's runtime preload URLs, so __vitePreload's already-loaded
			// check dedupes instead of injecting a redundant <link
			// rel="preload"> for CSS already on the page (the "preloaded
			// but not used" console warning on every dashboard load).
			relative: false
		},
		files: {
			assets: 'public'
		},
		alias: {
			$lib: 'src/lib',
			$components: 'src/components',
			$routes: 'src/routes',
			$shared: 'packages/shared/src',
			'@': 'src'
		}
	}
};

export default config;
