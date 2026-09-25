#!/usr/bin/env node
/**
 * ws-smoke.mjs — automated live check of the gateway's WebSocket streams.
 *
 * Connects with the INTERNAL_API_SECRET (same auth the BFF/cron use, and the
 * same `?token=` wire format the browser client uses) to:
 *   - /ws/quotes  (Finnhub bridge — trades expected while the US session is open)
 *   - /ws/crypto  (Coinbase bridge — trades expected 24/7)
 *
 * Pass criteria:
 *   - both upgrades succeed (101) and reach  {type:'status', status:'open'}
 *   - /ws/crypto receives >= 1 trade
 *   - /ws/quotes receives >= 1 trade when the US market is open
 *     (outside the session the stock stream legitimately has no trades —
 *     'open' status alone is enough then)
 *
 * Usage:   node scripts/ws-smoke.mjs [seconds]     (default 30)
 * Env:     WORKER_URL (or VITE_WORKER_URL), INTERNAL_API_SECRET
 *          — falls back to parsing the repo root .env
 * Exit:    0 pass, 1 fail, 2 config error
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile() {
	if (process.env.INTERNAL_API_SECRET && (process.env.WORKER_URL || process.env.VITE_WORKER_URL)) return;
	try {
		for (const line of readFileSync(join(root, '.env'), 'utf8').split('\n')) {
			const m = /^\s*([A-Z_]+)\s*=\s*(.*)\s*$/.exec(line);
			if (!m) continue;
			const key = m[1];
			let val = m[2].replace(/^["']|["']$/g, '');
			if (key === 'VITE_WORKER_URL' && !process.env.WORKER_URL) process.env.WORKER_URL = val;
			if (key === 'INTERNAL_API_SECRET') process.env.INTERNAL_API_SECRET ||= val;
		}
	} catch {
		/* no .env — rely on real env */
	}
}
loadEnvFile();

const WORKER = (process.env.WORKER_URL || process.env.VITE_WORKER_URL || '').replace(/\/+$/, '');
const SECRET = process.env.INTERNAL_API_SECRET || '';
const DURATION_MS = (Number(process.argv[2]) || 30) * 1000;

if (!WORKER || !SECRET) {
	console.error('[ws-smoke] WORKER_URL / INTERNAL_API_SECRET not configured');
	process.exit(2);
}

function isMarketOpen() {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: 'America/New_York',
		weekday: 'short',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	}).formatToParts(new Date());
	const get = (t) => parts.find((p) => p.type === t)?.value || '';
	const wd = get('weekday');
	if (wd === 'Sat' || wd === 'Sun') return false;
	const mins = parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10);
	return mins >= 570 && mins < 960; // 09:30–16:00 ET
}

function stream(name, route, symbols, { requireTrades }) {
	return new Promise((resolve) => {
		const url = `${WORKER}${route}?symbols=${encodeURIComponent(symbols.join(','))}&token=${encodeURIComponent(SECRET)}`;
		const result = { name, upgraded: false, statusOpen: false, statuses: [], tradesBySymbol: {}, firstTradeMs: null, closeCode: null, error: null };
		const ws = new WebSocket(url);
		const startedAt = Date.now();
		const done = () => {
			try { ws.close(); } catch { /* ignore */ }
			resolve(result);
		};
		const timer = setTimeout(done, DURATION_MS);
		ws.onopen = () => { result.upgraded = true; };
		ws.onmessage = (ev) => {
			let msg;
			try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch { return; }
			if (msg.type === 'status') {
				result.statuses.push(msg.status);
				if (msg.status === 'open') result.statusOpen = true;
				return;
			}
			if (msg.type === 'trade' && msg.symbol) {
				result.tradesBySymbol[msg.symbol] = (result.tradesBySymbol[msg.symbol] || 0) + 1;
				if (result.firstTradeMs === null) result.firstTradeMs = Date.now() - startedAt;
				if (!requireTrades && Object.keys(result.tradesBySymbol).length > 0 && result.statusOpen) {
					clearTimeout(timer); done(); // crypto: early-exit on first trade
				}
			}
		};
		ws.onerror = () => { result.error = 'socket error'; };
		ws.onclose = (ev) => { result.closeCode = ev.code; if (!result.error && ev.code !== 1000 && ev.code !== 1005) result.error = `close code ${ev.code}`; };
	});
}

const marketOpen = isMarketOpen();
console.log(`[ws-smoke] ${WORKER} | US market ${marketOpen ? 'OPEN' : 'CLOSED'} | window ${DURATION_MS / 1000}s`);

const results = await Promise.all([
	stream('stocks /ws/quotes', '/ws/quotes', ['AAPL', 'MSFT'], { requireTrades: false }),
	stream('crypto /ws/crypto', '/ws/crypto', ['BTC-USD', 'ETH-USD'], { requireTrades: true })
]);

let pass = true;
for (const r of results) {
	const trades = Object.values(r.tradesBySymbol).reduce((a, b) => a + b, 0);
	// Stocks: trades required only when the market is open (Finnhub sends none outside the session).
	const needTrades = r.name.startsWith('stocks') ? marketOpen : true;
	const ok = r.upgraded && r.statusOpen && !r.error && (!needTrades || trades > 0);
	if (!ok) pass = false;
	console.log(
		`${ok ? 'PASS' : 'FAIL'}  ${r.name}  upgrade=${r.upgraded} status=[${r.statuses.join(',') || '-'}] ` +
		`trades=${JSON.stringify(r.tradesBySymbol)} first=${r.firstTradeMs !== null ? r.firstTradeMs + 'ms' : '-'} ` +
		`close=${r.closeCode ?? '-'} err=${r.error ?? '-'}`
	);
}
process.exit(pass ? 0 : 1);
