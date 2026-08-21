import adapter from '@sveltejs/adapter-vercel';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	preprocess: vitePreprocess(),
	kit: {
		adapter: adapter({ regions: ['sin1'], runtime: 'nodejs22.x' }),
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
