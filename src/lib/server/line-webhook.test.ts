import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleLineWebhook, type LineWebhookDeps, type LinkOutcome } from './line-webhook.ts';

// ─── fake deps ─────────────────────────────────────────────────────────────

interface DepsState {
	replies: { replyToken: string; text: string }[];
	links: { userId: string; lineUserId: string; code: string }[];
	unlinks: string[];
	getByLinkCodeResult: { user_id: string } | null;
	linkResult: LinkOutcome;
	getByLineUserIdResult: { user_id: string } | null;
	linkThrows?: Error;
	getByLineUserIdThrows?: Error;
	unlinkThrows?: Error;
}

function makeDeps(overrides: Partial<DepsState> = {}): { deps: LineWebhookDeps; state: DepsState } {
	const state: DepsState = {
		replies: [],
		links: [],
		unlinks: [],
		getByLinkCodeResult: { user_id: 'user_1' },
		linkResult: { ok: true },
		getByLineUserIdResult: { user_id: 'user_1' },
		...overrides
	};
	const okReply = { ok: true as const };
	const deps: LineWebhookDeps = {
		secretConfigured: () => true,
		verify: () => true,
		reply: async (replyToken, messages) => {
			state.replies.push({ replyToken, text: messages[0]?.type === 'text' ? messages[0].text : '' });
			return okReply;
		},
		getByLinkCode: async () => state.getByLinkCodeResult,
		linkLineAccount: async (userId, lineUserId, code) => {
			if (state.linkThrows) throw state.linkThrows;
			state.links.push({ userId, lineUserId, code });
			return state.linkResult;
		},
		getByLineUserId: async () => {
			if (state.getByLineUserIdThrows) throw state.getByLineUserIdThrows;
			return state.getByLineUserIdResult;
		},
		unlinkLineAccount: async (userId) => {
			if (state.unlinkThrows) throw state.unlinkThrows;
			state.unlinks.push(userId);
		}
	};
	return { deps, state };
}

function body(events: unknown[]): string {
	return JSON.stringify({ events });
}

function event(partial: Record<string, unknown>): Record<string, unknown> {
	return partial;
}

// ─── gatekeeping: signature / config / JSON ────────────────────────────────

test('invalid signature → 401', async () => {
	const { deps } = makeDeps();
	const res = await handleLineWebhook({ body: body([]), signature: 'bogus' }, { ...deps, verify: () => false });
	assert.equal(res.status, 401);
});

test('missing signature → 401', async () => {
	const { deps } = makeDeps();
	const res = await handleLineWebhook({ body: body([]), signature: '' }, deps);
	assert.equal(res.status, 401);
});

test('secret not configured → 503, no event processing', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([event({ type: 'follow', replyToken: 'rt' })]), signature: 'sig' },
		{ ...deps, secretConfigured: () => false }
	);
	assert.equal(res.status, 503);
	assert.equal(state.replies.length, 0);
});

test('valid signature but invalid JSON → 400', async () => {
	const { deps } = makeDeps();
	const res = await handleLineWebhook({ body: 'not json {{{', signature: 'sig' }, deps);
	assert.equal(res.status, 400);
});

// ─── follow ────────────────────────────────────────────────────────────────

test('follow event → welcome reply, 200', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([event({ type: 'follow', replyToken: 'rt1', source: { userId: 'U123' } })]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.replies.length, 1);
	assert.equal(state.replies[0].replyToken, 'rt1');
	assert.match(state.replies[0].text, /Welcome to ValphaSignet/);
});

test('follow without replyToken → no reply, no crash, 200', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([event({ type: 'follow', source: { userId: 'U123' } })]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.replies.length, 0);
});

// ─── message / link code ───────────────────────────────────────────────────

function messageEvent(text: string, lineUserId = 'U777', replyToken = 'rt2') {
	return event({
		type: 'message',
		replyToken,
		source: { userId: lineUserId },
		message: { type: 'text', text }
	});
}

test('valid 6-digit code → atomic link + success reply', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([messageEvent('123456')]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.deepEqual(state.links, [{ userId: 'user_1', lineUserId: 'U777', code: '123456' }]);
	assert.equal(state.replies.length, 1);
	assert.match(state.replies[0].text, /linked successfully/i);
});

test('code not owned by anyone → invalid-code reply, no link attempt', async () => {
	const { deps, state } = makeDeps({ getByLinkCodeResult: null });
	const res = await handleLineWebhook(
		{ body: body([messageEvent('000000')]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.links.length, 0);
	assert.match(state.replies[0].text, /Invalid or expired code/);
});

test('link rejected: LINE account in use → helpful reply, no silent 500', async () => {
	const { deps, state } = makeDeps({ linkResult: { ok: false, reason: 'line_account_in_use' } });
	const res = await handleLineWebhook(
		{ body: body([messageEvent('123456')]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.match(state.replies[0].text, /already linked to another/);
});

test('link rejected: code invalid at redemption (expired/used race) → invalid-code reply', async () => {
	const { deps, state } = makeDeps({ linkResult: { ok: false, reason: 'code_invalid' } });
	const res = await handleLineWebhook(
		{ body: body([messageEvent('123456')]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.match(state.replies[0].text, /Invalid or expired code/);
});

test('link db_error → generic failure reply, still 200', async () => {
	const { deps, state } = makeDeps({ linkResult: { ok: false, reason: 'db_error' } });
	const res = await handleLineWebhook(
		{ body: body([messageEvent('123456')]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.match(state.replies[0].text, /Something went wrong/);
});

test('non-text message → ignored', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{
			body: body([
				event({
					type: 'message',
					replyToken: 'rt',
					source: { userId: 'U1' },
					message: { type: 'image', id: 'img' }
				})
			]),
			signature: 'sig'
		},
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.replies.length, 0);
	assert.equal(state.links.length, 0);
});

test('text that is not a 6-digit code → ignored', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([messageEvent('hello there')]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.links.length, 0);
	assert.equal(state.replies.length, 0);
});

// ─── unfollow ──────────────────────────────────────────────────────────────

test('unfollow with known LINE id → unlink called', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([event({ type: 'unfollow', source: { userId: 'U777' } })]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.deepEqual(state.unlinks, ['user_1']);
});

test('unfollow with unknown LINE id → no unlink, 200', async () => {
	const { deps, state } = makeDeps({ getByLineUserIdResult: null });
	const res = await handleLineWebhook(
		{ body: body([event({ type: 'unfollow', source: { userId: 'U404' } })]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.unlinks.length, 0);
});

// ─── robustness ────────────────────────────────────────────────────────────

test('empty events array → 200', async () => {
	const { deps } = makeDeps();
	const res = await handleLineWebhook({ body: body([]), signature: 'sig' }, deps);
	assert.equal(res.status, 200);
	assert.deepEqual(res.json, { ok: true });
});

test('unknown event type → skipped safely, 200', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([event({ type: 'postback', replyToken: 'rt', source: { userId: 'U1' } })]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.replies.length, 0);
});

test('event without source.userId → skipped safely', async () => {
	const { deps, state } = makeDeps();
	const res = await handleLineWebhook(
		{ body: body([event({ type: 'follow', replyToken: 'rt', source: {} })]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.replies.length, 0);
});

test('one failing event does not break the batch: later events still processed, still 200', async () => {
	const { deps, state } = makeDeps({ getByLineUserIdThrows: new Error('supabase down') });
	const res = await handleLineWebhook(
		{
			body: body([
				event({ type: 'unfollow', source: { userId: 'U1' } }), // throws inside deps
				event({ type: 'follow', replyToken: 'rt9', source: { userId: 'U2' } }) // must still run
			]),
			signature: 'sig'
		},
		deps
	);
	assert.equal(res.status, 200);
	assert.equal(state.replies.length, 1);
	assert.equal(state.replies[0].replyToken, 'rt9');
});

test('link throwing unexpectedly → isolated, 200, no crash', async () => {
	const { deps } = makeDeps({ linkThrows: new Error('unexpected') });
	const res = await handleLineWebhook(
		{ body: body([messageEvent('123456')]), signature: 'sig' },
		deps
	);
	assert.equal(res.status, 200);
});
