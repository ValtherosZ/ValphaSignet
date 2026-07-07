import { buildClerkProps } from 'svelte-clerk/server';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => {
	return {
		...buildClerkProps(locals.auth()),
		// Surface the detected UI language to the client so the root layout
		// can initialize the i18n store on mount (see +layout.svelte).
		lang: locals.lang
	};
};
