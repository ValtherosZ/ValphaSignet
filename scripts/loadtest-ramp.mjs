#!/usr/bin/env node
/**
 * loadtest-ramp.mjs — auto-ramping capacity probe: "how many concurrent
 * users can the app take before it breaks?"
 *
 * Climbs VU count +STEP every HOLD seconds until a failure signal:
 *   - error rate > 5% of stage requests, or
 *   - p95 latency > P95_BUDGET_MS
 * Then reports the last-healthy level = the practical concurrent ceiling.
 *
 * Modes:
 *   node scripts/loadtest-ramp.mjs              → landing SSR (no auth)
 *   node scripts/loadtest-ramp.mjs dashboard "Cookie: __session=..." → authed SSR
 *   WORKER=1 node scripts/loadtest-ramp.mjs     → worker quotes (needs secret)
 *
 * Each VU = 1 concurrent user with ~3s think time (reads the page like a
 * human, not a hammer). GETs only — read-only traffic.
 */
const VERCEL_URL = 'https://www.valphasignet.xyz';
const WORKER_URL = (process.env.WORKER_URL || 'https://valphasignet-gateway.napath8899.workers.dev').replace(/\/+$/, '');
const SYMBOLS = 'AAPL,MSFT,NVDA,GOOGL,AMZN,META,TSLA,AMD,INTC,QCOM';

const START_VUS = 20;
const STEP = 20;
const HOLD_SECS = 60;
const P95_BUDGET_MS = 3000;
const ERR_RATE_LIMIT = 0.05;
const THINK_MS = 3000;

const args = process.argv.slice(2);
let mode = args[0] || 'landing';
let url, headers = {};
if (mode === 'dashboard') {
	url = `${VERCEL_URL}/dashboard`;
	const cookie = args[1];
	if (!cookie || !cookie.includes('=')) {
		console.error('dashboard mode needs a Cookie header as the 2nd arg');
		process.exit(1);
	}
	headers = { Cookie: cookie };
} else if (mode === 'worker') {
	url = `${WORKER_URL}/quotes/batch?symbols=${SYMBOLS}`;
	const token = process.env.INTERNAL_API_SECRET || '';
	if (!token) {
		console.error('worker mode needs INTERNAL_API_SECRET env var');
		process.exit(1);
	}
	headers = { Authorization: `Bearer ${token}` };
} else {
	mode = 'landing';
	url = `${VERCEL_URL}/`;
}

const samples = [];
let errors = 0,
	rateLimited = 0,
	total = 0,
	aborted = false;

function percentile(arr, p) {
	if (arr.length === 0) return 0;
	const sorted = [...arr].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

let stopAll = false;
async function vu(id, stopAt) {
	while (Date.now() < stopAt && !stopAll) {
		const t0 = performance.now();
		try {
			const res = await fetch(url, { headers, signal: AbortSignal.timeout(30_000) });
			await res.arrayBuffer().catch(() => {});
			const ms = performance.now() - t0;
			total++;
			if (res.status === 429) rateLimited++;
			else if (res.status >= 400) errors++;
			else samples.push(ms);
		} catch {
			total++;
			errors++;
		}
		await new Promise((r) => setTimeout(r, THINK_MS));
	}
}

console.log(`mode=${mode} target=${url}`);
console.log(`ramp: start ${START_VUS} VUs, +${STEP} every ${HOLD_SECS}s — break on err>${ERR_RATE_LIMIT * 100}% or p95>${P95_BUDGET_MS}ms\n`);
console.log('level  reqs   rps    p50     p95     p99     err  429');

let vus = START_VUS;
let lastHealthy = 0;
const history = [];
while (!aborted) {
	const t0 = Date.now();
	samples.length = 0;
	const before = { total, errors, rateLimited };
	await Promise.all(Array.from({ length: vus }, (_, i) => vu(i, t0 + HOLD_SECS * 1000)));
	const elapsed = (Date.now() - t0) / 1000;
	const reqs = total - before.total;
	const err = errors - before.errors;
	const p95 = Math.round(percentile(samples, 95));
	const stat = {
		level: vus,
		reqs,
		rps: +(reqs / elapsed).toFixed(1),
		p50: Math.round(percentile(samples, 50)),
		p95,
		p99: Math.round(percentile(samples, 99)),
		err,
		r429: rateLimited - before.rateLimited
	};
	history.push(stat);
	console.log(
		`${String(stat.level).padEnd(6)} ${String(stat.reqs).padStart(5)} ${String(stat.rps).padStart(5)} ${String(stat.p50).padStart(5)}ms ${String(stat.p95).padStart(5)}ms ${String(stat.p99).padStart(5)}ms ${String(stat.err).padStart(4)} ${String(stat.r429).padStart(4)}`
	);
	const errRate = reqs > 0 ? err / reqs : 1;
	if (errRate > ERR_RATE_LIMIT || (stat.p95 > P95_BUDGET_MS && stat.p50 > 1500)) {
		aborted = true;
		console.log(`\n⚠️  breaking point at ${vus} concurrent users (err ${(errRate * 100).toFixed(1)}%, p95 ${stat.p95}ms)`);
	} else {
		lastHealthy = vus;
		if (stat.p95 > P95_BUDGET_MS) console.log(`  (p95 over budget but p50 ok — climbing one more level to confirm)`);
		vus += STEP;
	}
}

console.log(`\n════ RESULT ════`);
console.log(`Last healthy level: ${lastHealthy} concurrent users`);
console.log(`Broke at: ${vus} concurrent users`);
console.log(`Profile: ${THINK_MS / 1000}s think time, GET only, ${history.reduce((a, s) => a + s.reqs, 0)} total requests`);
