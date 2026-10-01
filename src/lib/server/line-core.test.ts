import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
	verifyLineSignature,
	replyToLine,
	pushToLine,
	maskLineId
} from './line-core.ts';

const SECRET = 'test-channel-secret';
// Sentinel token — tests assert it is sent to LINE but NEVER logged.
const TOKEN = 'SENTINEL_TOKEN_must_not_leak';

function sign(body: string, secret: string = SECRET): string {
	return createHmac('sha256', secret).update(body).digest('base64');
}

// ─── Signature verification ────────────────────────────────────────────────

test('verifyLineSignature: valid signature → accepted', () => {
	const body = JSON.stringify({ events: [{ type: 'follow' }] });
	assert.equal(verifyLineSignature(body, sign(body), SECRET), true);
});

test('verifyLineSignature: invalid signature → rejected', () => {
	const body = '{"events":[]}';
	const sig = sign('{"events":[{"type":"message"}]}'); // signed different body
	assert.equal(verifyLineSignature(body, sig, SECRET), false);
});

test('verifyLineSignature: missing signature → rejected', () => {
	assert.equal(verifyLineSignature('{}', '', SECRET), false);
});

test('verifyLineSignature: missing secret → rejected', () => {
	assert.equal(verifyLineSignature('{}', sign('{}'), ''), false);
});

test('verifyLineSignature: wrong secret → rejected', () => {
	assert.equal(verifyLineSignature('{}', sign('{}', 'other-secret'), SECRET), false);
});

test('verifyLineSignature: malformed signature (wrong length / not base64) → rejected without throwing', () => {
	assert.equal(verifyLineSignature('{}', 'short', SECRET), false);
	assert.equal(verifyLineSignature('{}', '!!!not-base64!!!', SECRET), false);
	// Correct base64 length but garbage bytes — length matches, compare fails.
	assert.equal(verifyLineSignature('{}', Buffer.from('x'.repeat(32)).toString('base64'), SECRET), false);
});

// ─── fetch stubbing + log capture helpers ─────────────────────────────────

function withFetch<T>(stub: (url: string, init?: RequestInit) => Promise<Response>, fn: () => Promise<T>): Promise<T> {
	const orig = globalThis.fetch;
	globalThis.fetch = stub as unknown as typeof fetch;
	return fn().finally(() => {
		globalThis.fetch = orig;
	});
}

function withCapturedLogs<T>(fn: () => Promise<T>): Promise<{ result: T; logs: string[] }> {
	const origError = console.error;
	const logs: string[] = [];
	console.error = (...args: unknown[]) => {
		logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
	};
	return fn()
		.then((result) => ({ result, logs }))
		.finally(() => {
			console.error = origError;
		});
}

function lineResponse(status: number, body: Record<string, unknown> = {}): Response {
	return new Response(JSON.stringify(body), { status });
}

// ─── replyToLine ───────────────────────────────────────────────────────────

test('replyToLine: 200 → ok', async () => {
	let captured: { url?: string; auth?: string; body?: unknown } = {};
	const r = await withFetch(
		async (url, init) => {
			captured = {
				url: String(url),
				auth: (init?.headers as Record<string, string>)?.Authorization,
				body: JSON.parse(String(init?.body))
			};
			return lineResponse(200);
		},
		() => replyToLine(TOKEN, 'reply-token-1', [{ type: 'text', text: 'hi' }])
	);
	assert.deepEqual(r, { ok: true });
	assert.equal(captured.url, 'https://api.line.me/v2/bot/message/reply');
	assert.equal(captured.auth, `Bearer ${TOKEN}`);
	assert.deepEqual(captured.body, { replyToken: 'reply-token-1', messages: [{ type: 'text', text: 'hi' }] });
});

test('replyToLine: missing token → config failure, no fetch', async () => {
	let called = false;
	const r = await withFetch(
		async () => {
			called = true;
			return lineResponse(200);
		},
		() => replyToLine('', 'rt', [{ type: 'text', text: 'hi' }])
	);
	assert.equal(called, false);
	assert.deepEqual(r, { ok: false, category: 'config' });
});

// ─── pushToLine status mapping ─────────────────────────────────────────────

const statusCases: [number, string][] = [
	[400, 'bad_request'],
	[401, 'auth'],
	[403, 'auth'],
	[429, 'rate_limit'],
	[500, 'upstream'],
	[503, 'upstream']
];

for (const [status, category] of statusCases) {
	test(`pushToLine: HTTP ${status} → ${category} failure with status captured`, async () => {
		const { result } = await withCapturedLogs(() =>
			withFetch(
				async () => lineResponse(status, { message: `line said ${status}` }),
				() => pushToLine(TOKEN, 'U1234abcdef456', [{ type: 'text', text: 'x' }])
			)
		);
		assert.equal(result.ok, false);
		assert.equal(result.ok === false && result.category, category);
		assert.equal(result.ok === false && result.status, status);
	});
}

test('pushToLine: 200 → ok', async () => {
	const r = await withFetch(
		async () => lineResponse(200),
		() => pushToLine(TOKEN, 'U1234abcdef456', [{ type: 'text', text: 'x' }])
	);
	assert.deepEqual(r, { ok: true });
});

test('pushToLine: network error → network failure, no throw', async () => {
	const { result } = await withCapturedLogs(() =>
		withFetch(
			async () => {
				throw new Error('socket hang up');
			},
			() => pushToLine(TOKEN, 'U1234abcdef456', [{ type: 'text', text: 'x' }])
		)
	);
	assert.equal(result.ok, false);
	assert.equal(result.ok === false && result.category, 'network');
});

// ─── Log hygiene: mask LINE ids, never log the token ───────────────────────

test('pushToLine failure logs: LINE id masked, token NEVER logged, body snippet captured', async () => {
	const LINE_ID = 'U1234abcdefSUPERSECRET987654321';
	const { logs } = await withCapturedLogs(() =>
		withFetch(
			async () => lineResponse(400, { message: 'Invalid reply token' }),
			() => pushToLine(TOKEN, LINE_ID, [{ type: 'text', text: 'x' }])
		)
	);
	const all = logs.join('\n');
	assert.ok(all.includes('[line] push failed'), 'has [line] prefix');
	assert.ok(all.includes('HTTP 400'), 'has HTTP status');
	assert.ok(all.includes('Invalid reply token'), 'has body snippet');
	assert.ok(!all.includes(LINE_ID), 'full LINE id not logged');
	assert.ok(all.includes(maskLineId(LINE_ID)), 'masked id logged');
	assert.ok(!all.includes(TOKEN), 'token must never be logged');
	assert.ok(!all.includes('Bearer'), 'authorization header must never be logged');
});
