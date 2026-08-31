import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/**
 * Doubled-path safety net for the SIGN-UP flow — mirror of the login side
 * (login/sso-callback/sso-callback). Some Clerk component-auth continuations
 * append `/sso-callback` to a redirect_url that already points at the
 * callback page, producing `/signup/sso-callback/sso-callback` (observed live
 * from a real OAuth registration -> 404 -> "Unable to complete action").
 * Deduplicate: 307 to the single path with the full query string preserved.
 */
export const GET: RequestHandler = ({ url }) => {
	const target = `/signup/sso-callback${url.search}`;
	throw redirect(307, target);
};
