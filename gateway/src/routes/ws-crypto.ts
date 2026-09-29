/**
 * `GET /ws/crypto?symbols=BTC-USD,ETH-USD&token=<jwt>` — real-time CRYPTO
 * trade stream upgrade, bridged from Coinbase's public ticker feed.
 *
 * Same auth pattern as `/ws/quotes` (browsers can't set handshake headers, so
 * the Clerk JWT rides `?token=`). Symbols must be Yahoo-style `*-USD` pairs —
 * the app's canonical crypto format — which Coinbase product ids match
 * directly (BTC-USD, ETH-USD, SOL-USD, …). Anything Coinbase doesn't list is
 * simply never ticked; those pairs keep the 10s Yahoo poll fallback.
 */
import type { Env } from '../env';
import { resolveAuth } from '../auth';
import { limitIp, rateLimitedWsClose } from '../lib/http';

const MAX_WS_SYMBOLS = 40;

export async function handleWsCrypto(env: Env, url: URL, req: Request): Promise<Response> {
	// Per-IP limit BEFORE auth (same rationale as /ws/quotes — a handshake
	// flood costs a JWKS verify + DO fetch each). Rejection uses a 4001 WS
	// close so the client hub can see it and back off (rateLimitedWsClose).
	const limited = await limitIp(env, req, 'ws');
	if (limited) return rateLimitedWsClose();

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
	const invalid = symbols.filter((s) => !/^[A-Z0-9]+-USD$/.test(s));
	if (invalid.length > 0) {
		return Response.json({ error: `not crypto pairs: ${invalid.join(',')}` }, { status: 400 });
	}
	if (symbols.length > MAX_WS_SYMBOLS) {
		return Response.json({ error: `too many symbols (max ${MAX_WS_SYMBOLS})` }, { status: 400 });
	}

	if (req.headers.get('Upgrade') !== 'websocket') {
		return new Response('Expected WebSocket upgrade', { status: 426 });
	}

	const id = env.CRYPTO_STREAM.idFromName('global');
	const doUrl = new URL(url);
	doUrl.pathname = '/ws';
	doUrl.search = `?symbols=${encodeURIComponent(symbols.join(','))}`;
	try {
		return await env.CRYPTO_STREAM.get(id).fetch(new Request(doUrl, req));
	} catch (e) {
		console.error('[ws-crypto] stream DO unreachable:', e instanceof Error ? e.message : e);
		return Response.json({ error: 'stream unavailable' }, { status: 503, headers: { 'Retry-After': '5' } });
	}
}
