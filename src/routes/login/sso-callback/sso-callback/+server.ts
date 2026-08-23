import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/**
 * Doubled-path safety net: some Clerk component-auth continuations append
 * `/sso-callback` to a redirect_url that already points at the callback page,
 * producing `/login/sso-callback/sso-callback` (observed live from a real
 * LINE sign-in attempt -> 404 -> retry loop). Deduplicate: 307 to the single
 * path with the full query string preserved.
 */
export const GET: RequestHandler = ({ url }) => {
	const target = `/login/sso-callback${url.search}`;
	throw redirect(307, target);
};
