/**
 * `GET /ws/quotes?symbols=AAPL,MSFT&token=<jwt>` — real-time trade stream upgrade.
 *
 * Browsers cannot set headers on a WebSocket handshake, so the Clerk JWT is
 * passed via `?token=` and verified here (reusing the same RS256/JWKS path as
 * `resolveAuth`). On success the upgrade is forwarded to the singleton
 * `FinnhubStreamDO`, which bridges Finnhub's WS and fans trades back.
 *
 * `symbols` accepts comma-separated symbols so a client can stream all held
 * positions over ONE connection. The legacy single `symbol=` param is still
 * supported (stock detail page / trade dialog) and normalized into `symbols`.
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

	const rawSymbols = url.searchParams.get('symbols') ?? url.searchParams.get('symbol') ?? '';
	const symbols = rawSymbols
		.split(',')
		.map((s) => s.trim().toUpperCase())
		.filter((s) => s.length > 0);
	if (symbols.length === 0) return new Response('symbols required', { status: 400 });

	if (req.headers.get('Upgrade') !== 'websocket') {
		return new Response('Expected WebSocket upgrade', { status: 426 });
	}

	// Forward the upgrade to the singleton DO. It owns the upstream + fan-out.
	const id = env.FINNHUB_STREAM.idFromName('global');
	const doUrl = new URL(url);
	doUrl.pathname = '/ws';
	doUrl.search = `?symbols=${encodeURIComponent(symbols.join(','))}`;
	return env.FINNHUB_STREAM.get(id).fetch(new Request(doUrl, req));
}
