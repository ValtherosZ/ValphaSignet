/**
 * `GET /ws/quotes?symbol=AAPL&token=<jwt>` — real-time trade stream upgrade.
 *
 * Browsers cannot set headers on a WebSocket handshake, so the Clerk JWT is
 * passed via `?token=` and verified here (reusing the same RS256/JWKS path as
 * `resolveAuth`). On success the upgrade is forwarded to the singleton
 * `FinnhubStreamDO`, which bridges Finnhub's WS and fans trades back.
 */
import type { Env } from '../env';
import { resolveAuth } from '../auth';

export async function handleWsQuotes(env: Env, url: URL, req: Request): Promise<Response> {
	// Auth: prefer subprotocol, fall back to ?token= query.
	const token =
		(req.headers.get('Sec-WebSocket-Protocol') || '').split(',')[0]?.trim() ||
		url.searchParams.get('token') ||
		'';
	const auth = await resolveAuth(token ? `Bearer ${token}` : null, env);
	if (!auth) return new Response('Unauthorized', { status: 401 });

	const symbol = (url.searchParams.get('symbol') || '').trim().toUpperCase();
	if (!symbol) return new Response('symbol required', { status: 400 });

	if (req.headers.get('Upgrade') !== 'websocket') {
		return new Response('Expected WebSocket upgrade', { status: 426 });
	}

	// Forward the upgrade to the singleton DO. It owns the upstream + fan-out.
	const id = env.FINNHUB_STREAM.idFromName('global');
	const doUrl = new URL(url);
	doUrl.pathname = '/ws';
	doUrl.search = `?symbol=${encodeURIComponent(symbol)}`;
	return env.FINNHUB_STREAM.get(id).fetch(new Request(doUrl, req));
}
