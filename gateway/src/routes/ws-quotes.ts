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
import { limitIp, rateLimitedWsClose } from '../lib/http';

export async function handleWsQuotes(env: Env, url: URL, req: Request): Promise<Response> {
	// Per-IP limit BEFORE auth: a handshake flood costs a JWKS verify + DO
	// fetch each — cheap to throttle first. FAIL-OPEN on limiter blips.
	// Rejection uses a 4001 WS close (visible to the client hub) — see
	// rateLimitedWsClose for why a plain 429/403 is useless over WS.
	const limited = await limitIp(env, req, 'ws');
	if (limited) return rateLimitedWsClose();

	// Auth: prefer subprotocol, fall back to ?token= query.
	const token =
		(req.headers.get('Sec-WebSocket-Protocol') || '').split(',')[0]?.trim() ||
		url.searchParams.get('token') ||
		'';
	const auth = await resolveAuth(token ? `Bearer ${token}` : null, env);
	if (!auth) return Response.json({ error: 'forbidden' }, { status: 403 });

const rawSymbols = url.searchParams.get('symbols') ?? url.searchParams.get('symbol') ?? '';
const symbols = [...new Set(
	rawSymbols
		.split(',')
		.map((s) => s.trim().toUpperCase())
		.filter((s) => s.length > 0)
)];
if (symbols.length === 0) return Response.json({ error: 'symbols required' }, { status: 400 });
// Cap: each unique symbol adds an upstream Finnhub subscribe on the shared
// stream DO — an unbounded list is a quota-drain vector.
const MAX_WS_SYMBOLS = 40;
if (symbols.length > MAX_WS_SYMBOLS) {
	return Response.json({ error: `too many symbols (max ${MAX_WS_SYMBOLS})` }, { status: 400 });
}

	if (req.headers.get('Upgrade') !== 'websocket') {
		return new Response('Expected WebSocket upgrade', { status: 426 });
	}

	// Forward the upgrade to the singleton DO. It owns the upstream + fan-out.
	// The stub fetch can reject (DO unavailable / overloaded) — catch it so the
	// client gets an explicit retryable 503 instead of an opaque onError 500.
	const id = env.FINNHUB_STREAM.idFromName('global');
	const doUrl = new URL(url);
	doUrl.pathname = '/ws';
	doUrl.search = `?symbols=${encodeURIComponent(symbols.join(','))}`;
	try {
		return await env.FINNHUB_STREAM.get(id).fetch(new Request(doUrl, req));
	} catch (e) {
		console.error('[ws-quotes] stream DO unreachable:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'stream unavailable' }, { status: 503, headers: { 'Retry-After': '5' } });
	}
}
