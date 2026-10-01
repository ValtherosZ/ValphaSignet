#!/usr/bin/env node
/**
 * ops-smoke.mjs — no-secrets liveness probe of the price pipeline's public
 * surface. Companion to ws-smoke.mjs (which needs INTERNAL_API_SECRET for
 * the authed WS streams). Runs on a schedule via .github/workflows/ops-smoke.yml
 * during US market hours and manually via workflow_dispatch.
 *
 * Checks (all read-only, no auth):
 *   1. Gateway alive + auth boundary intact: /quotes/batch and /ws/quotes
 *      unauthenticated probes MUST return 403 (anything else = route/auth
 *      regression or a full outage).
 *   2. Coinbase public WS: BTC-USD/ETH-USD ticker trades flow (the /ws/crypto
 *      upstream) within 20s.
 *   3. Yahoo chart API: AAPL meta carries a positive regularMarketPrice (the
 *     crypto/stock fallback provider).
 *   4. LINE webhook: unsigned POST to the app must 401 (signature enforcement).
 *
 * Usage:  node scripts/ops-smoke.mjs
 * Env:    WORKER_URL (optional; defaults to the production gateway)
 * Exit:   0 pass, 1 fail
 */
const WORKER = (process.env.WORKER_URL || 'https://valphasignet-gateway.napath8899.workers.dev').replace(/\/+$/, '');

let pass = true;
const check = (name, ok, detail = '') => {
	if (!ok) pass = false;
	console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
};

// 1. Gateway auth boundary (REST + WS).
async function probeGateway() {
	const rest = await fetch(`${WORKER}/quotes/batch?symbols=AAPL`).then((r) => r.status).catch(() => 'error');
	check('gateway /quotes/batch unauth -> 403', rest === 403, `got ${rest}`);

	// No Upgrade headers: node fetch forbids them, and the route 403s on the
	// missing token before it ever looks at the upgrade anyway.
	const wsProbe = await fetch(`${WORKER}/ws/quotes?symbols=AAPL`)
		.then((r) => r.status)
		.catch(() => 'error');
	check('gateway /ws/quotes unauth -> 403', wsProbe === 403, `got ${wsProbe}`);
}

// 2. Coinbase public ticker feed (the /ws/crypto upstream).
function probeCoinbase() {
	return new Promise((resolve) => {
		const tickers = {};
		let settled = false;
		const finish = (ok) => {
			if (settled) return;
			settled = true;
			try { ws.close(); } catch { /* ignore */ }
			check('coinbase wss ticker (BTC-USD, ETH-USD)', ok, ok ? `${Object.keys(tickers).length} pair(s) ticked` : 'no tickers in 20s');
			resolve();
		};
		const ws = new WebSocket('wss://ws-feed.exchange.coinbase.com');
		const timer = setTimeout(() => finish(Object.keys(tickers).length > 0), 20_000);
		ws.onopen = () => ws.send(JSON.stringify({ type: 'subscribe', product_ids: ['BTC-USD', 'ETH-USD'], channels: ['ticker'] }));
		ws.onmessage = (ev) => {
			try {
				const m = JSON.parse(ev.data);
				if (m.type === 'ticker' && m.product_id) {
					tickers[m.product_id] = Number(m.price);
					if (tickers['BTC-USD'] && tickers['ETH-USD']) {
						clearTimeout(timer);
						finish(true);
					}
				}
			} catch { /* ignore */ }
		};
		ws.onerror = () => { clearTimeout(timer); finish(false); };
	});
}

// 3. Yahoo chart meta (the fallback provider for stocks + crypto).
async function probeYahoo() {
	try {
		const res = await fetch('https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=1d&interval=30m', {
			headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' },
			signal: AbortSignal.timeout(10_000)
		});
		const meta = (await res.json())?.chart?.result?.[0]?.meta;
		const price = meta?.regularMarketPrice;
		check('yahoo chart AAPL meta', typeof price === 'number' && price > 0, `price ${price ?? 'missing'}`);
	} catch (e) {
		check('yahoo chart AAPL meta', false, e instanceof Error ? e.message : 'error');
	}
}

// 4. LINE webhook boundary (app side): an unsigned POST must be rejected
//    with 401 — proves the endpoint is live AND signature verification is
//    enforcing. Sends no messages, needs no secrets.
async function probeLineWebhook() {
	const site = (process.env.SITE_URL || 'https://valphasignet.xyz').replace(/\/+$/, '');
	const res = await fetch(`${site}/api/line/webhook`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: '{}',
		signal: AbortSignal.timeout(10_000)
	})
		.then((r) => r.status)
		.catch(() => 'error');
	check('line webhook no-sig -> 401', res === 401, `got ${res}`);
}

console.log(`[ops-smoke] ${new Date().toISOString()} | ${WORKER}`);
await probeGateway();
await probeCoinbase();
await probeYahoo();
await probeLineWebhook();
process.exit(pass ? 0 : 1);
