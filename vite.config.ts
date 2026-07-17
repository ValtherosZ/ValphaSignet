import { defineConfig } from 'vite';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
	server: {
		port: 3000
	},
	build: {
		rollupOptions: {
			output: {
				manualChunks(id) {
					if (id.includes('node_modules/')) {
						if (
							id.includes('/layerchart/') ||
							id.includes('/layercake/') ||
							id.includes('/d3-')
						) {
							return 'charts';
						}
					}
				}
			}
		}
	},
	plugins: [
		tailwindcss(),
		sveltekit()
	]
});
