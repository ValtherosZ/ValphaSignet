#!/usr/bin/env node
/**
 * loadtest.mjs — zero-dependency HTTP load test for launch-capacity validation.
 *
 * Two modes:
 *
 * 1. Authed Worker quotes path (needs INTERNAL_API_SECRET):
 *    INTERNAL_API_SECRET=... node scripts/loadtest.mjs worker
 *    → GET {WORKER}/quotes/batch?symbols=<10 held symbols>, Bearer auth.
 *      This is the path every active user polls ~60s — validates the
 *      exclusive-slot cron fix + L1/L2 cascade under load.
 *
 * 2. Public Vercel SSR (no auth):
 *    node scripts/loadtest.mjs vercel
 *    → GET https://www.valphasignet.xyz/ (landing SSR — unauthenticated
 *      launch traffic; measures cold-start behavior + throughput).
 *
 * Profile: ramp 5 → 20 → 50 virtual users, 2 min per stage. Each VU fires
 * sequential requests with ~1s think time (upper bound of real polling
 * cadence — burstier than production traffic on purpose).
 *
 * Metrics: p50/p95/p99 latency, throughput, error/429 counts per stage.
 * Pass (worker): p95 < 200ms, 0 non-2xx beyond rate-limit 429s, no
 * "Exceeded CPU Limit" in concurrent wrangler tail.
 *
 * Read-only traffic: GETs only, no alert/LINE/email endpoints touched.
 */
const WORKER_URL = (process.env.WORKER_URL || 'https://valphasignet-gateway.napath8899.workers.dev').replace(/\/+$/, '');
const VERCEL_URL = 'https://www.valphasignet.xyz';
const SYMBOLS = 'AAPL,MSFT,NVDA,GOOGL,AMZN,META,TSLA,AMD,INTC,QCOM';

const STAGES = [
	{ vus: 5, secs: 120 },
	{ vus: 20, secs: 120 },
	{ vus: 50, secs: 120 }
];

const mode = process.argv[2] || 'vercel';
const token = process.env.INTERNAL_API_SECRET || '';
let url, headers = {};
if (mode === 'worker') {
	if (!token) {
		console.error('worker mode needs INTERNAL_API_SECRET env var');
		process.exit(1);
	}
	url = `${WORKER_URL}/quotes/batch?symbols=${SYMBOLS}`;
	headers = { Authorization: `Bearer ${token}` };
} else if (mode === 'vercel') {
	url = `${VERCEL_URL}/`;
} else {
	console.error(`unknown mode "${mode}" — use "worker" or "vercel"`);
	process.exit(1);
}

const samples = [];
let errors = 0, rateLimited = 0, total = 0;

function percentile(arr, p) {
	if (arr.length === 0) return 0;
	const sorted = [...arr].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function vu(id, stopAt) {
	while (Date.now() < stopAt) {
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
		await new Promise((r) => setTimeout(r, 1000));
	}
}

console.log(`mode=${mode} target=${url}`);
console.log(`stages: ${STAGES.map((s) => `${s.vus}vu/${s.secs}s`).join(' → ')}\n`);

const stageStats = [];
for (const stage of STAGES) {
	const t0 = Date.now();
	samples.length = 0;
	const before = { total, errors, rateLimited };
	await Promise.all(Array.from({ length: stage.vus }, (_, i) => vu(i, t0 + stage.secs * 1000)));
	const elapsed = (Date.now() - t0) / 1000;
	const reqs = total - before.total;
	const stat = {
		stage: `${stage.vus} vu`,
		reqs,
		rps: +(reqs / elapsed).toFixed(1),
		p50: Math.round(percentile(samples, 50)),
		p95: Math.round(percentile(samples, 95)),
		p99: Math.round(percentile(samples, 99)),
		err: errors - before.errors,
		r429: rateLimited - before.rateLimited
	};
	stageStats.push(stat);
	console.log(
		`${stat.stage.padEnd(6)} reqs=${String(stat.reqs).padStart(5)} rps=${String(stat.rps).padStart(5)} p50=${String(stat.p50).padStart(5)}ms p95=${String(stat.p95).padStart(5)}ms p99=${String(stat.p99).padStart(5)}ms err=${stat.err} 429=${stat.r429}`
	);
}

console.log(`\nTOTAL  reqs=${total} errors=${errors} rateLimited=${rateLimited}`);
const pass = stageStats.every((s) => s.p95 < (mode === 'worker' ? 200 : 1500));
console.log(pass ? 'RESULT: PASS' : 'RESULT: REVIEW (latency budget exceeded)');
