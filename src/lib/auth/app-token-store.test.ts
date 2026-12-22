import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTokenStore, jwtSub, type AppTokenExchange, type TokenStoreDeps } from './app-token-store.ts';

// ─── fakes ─────────────────────────────────────────────────────────────────

/** A fake JWT: only the payload matters to the store. Far-future by default. */
const jwt = (sub: string): string => `h.${btoa(JSON.stringify({ sub, exp: 9_000_000_000 }))}.s`;

function deferred<T>() {
	let resolve!: (v: T) => void;
	let reject!: (e: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

/** A Clerk-like session whose refreshes settle only when a test resolves them. */
function fakeSession() {
	const pending: Array<ReturnType<typeof deferred<string | null>>> = [];
	return {
		pending,
		object: {
			getToken: (): Promise<string | null> => {
				const d = deferred<string | null>();
				pending.push(d);
				return d.promise;
			}
		}
	};
}

/** Records every exchange; the caller decides what each one resolves to. */
function fakeExchange(onCall: (jwtIn: string) => Promise<AppTokenExchange | null> = (j) => Promise.resolve(ok(j))) {
	const calls: string[] = [];
	const fn: TokenStoreDeps['exchange'] = (j) => {
		calls.push(j);
		return onCall(j);
	};
	return { fn, calls };
}

const ok = (j: string, ttlMs = 14 * 60_000): AppTokenExchange => ({
	token: `app:${jwtSub(j)}`,
	expiresAt: Date.now() + ttlMs
});

const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

// ─── tests ─────────────────────────────────────────────────────────────────

test('caches the app token: a second call needs no refresh and no exchange', async () => {
	const session = fakeSession();
	const exchange = fakeExchange();
	const store = createTokenStore({ exchange: exchange.fn });
	const input = { session: session.object, userId: 'user_a' };

	const first = store.getToken(input);
	assert.equal(session.pending.length, 1);
	session.pending[0].resolve(jwt('user_a'));
	assert.equal(await first, 'app:user_a');
	assert.equal(await store.getToken(input), 'app:user_a');

	assert.equal(session.pending.length, 1, 'Clerk refreshed once');
	assert.equal(exchange.calls.length, 1, 'exchanged once');
});

test('dedupes concurrent callers into ONE Clerk refresh', async () => {
	const session = fakeSession();
	const exchange = fakeExchange();
	const store = createTokenStore({ exchange: exchange.fn });
	const input = { session: session.object, userId: 'user_a' };

	const calls = [store.getToken(input), store.getToken(input), store.getToken(input)];
	assert.equal(session.pending.length, 1);
	session.pending[0].resolve(jwt('user_a'));
	assert.deepEqual(await Promise.all(calls), ['app:user_a', 'app:user_a', 'app:user_a']);
	assert.equal(exchange.calls.length, 1);
});

test('an account switch during a Clerk refresh never hands over the previous user’s token', async () => {
	const session = fakeSession();
	const exchange = fakeExchange();
	const store = createTokenStore({ exchange: exchange.fn });

	// user_a starts a refresh (in flight)…
	const a = store.getToken({ session: session.object, userId: 'user_a' });
	// …then user_b becomes active in the same tab.
	const b = store.getToken({ session: session.object, userId: 'user_b' });
	assert.equal(session.pending.length, 2, 'user_b starts a refresh of her own');

	// user_a's refresh settles first — after the switch.
	session.pending[0].resolve(jwt('user_a'));
	assert.equal(await a, null, 'the stale refresh resolves to null');
	assert.deepEqual(exchange.calls, [], "user_a's token is never exchanged");

	session.pending[1].resolve(jwt('user_b'));
	assert.equal(await b, 'app:user_b');

	// Nothing of user_a's reached the cache: user_b keeps getting her own token.
	assert.equal(await store.getToken({ session: session.object, userId: 'user_b' }), 'app:user_b');
	assert.equal(session.pending.length, 2);
	assert.ok(exchange.calls.every((j) => jwtSub(j) === 'user_b'));
});

test('an account switch during an app-token exchange drops the exchanged token', async () => {
	const session = fakeSession();
	// Exchange #1 caches a short-lived app token; exchange #2 is held open.
	const second = deferred<AppTokenExchange | null>();
	let count = 0;
	const exchange = fakeExchange(() =>
		++count === 1 ? Promise.resolve(ok(jwt('user_a'), 5 * 60_000)) : count === 2 ? second.promise : Promise.resolve(ok(jwt('user_b')))
	);
	let clock = Date.now();
	const store = createTokenStore({ exchange: exchange.fn, now: () => clock });
	const asA = { session: session.object, userId: 'user_a' };

	// Seed the cache, then age the app token past its window (JWT still valid).
	const seed = store.getToken(asA);
	session.pending[0].resolve(jwt('user_a'));
	await seed;
	clock += 6 * 60_000;

	// Step 2: user_a's still-valid JWT is exchanged again (in flight)…
	const a = store.getToken(asA);
	await flush();
	assert.equal(exchange.calls.length, 2);

	// …and the account switches before it settles.
	const b = store.getToken({ session: session.object, userId: 'user_b' });
	second.resolve({ token: 'app:user_a', expiresAt: clock + 14 * 60_000 });
	assert.equal(await a, null, 'user_a gets null, not the late token');

	session.pending[1].resolve(jwt('user_b'));
	assert.equal(await b, 'app:user_b');
	assert.equal(await store.getToken({ session: session.object, userId: 'user_b' }), 'app:user_b');
	assert.equal(session.pending.length, 2, 'user_b’s token was cached, user_a’s was not');
});

test('a signed-out call clears the cache for the next user', async () => {
	const session = fakeSession();
	const exchange = fakeExchange();
	const store = createTokenStore({ exchange: exchange.fn });

	const seed = store.getToken({ session: session.object, userId: 'user_a' });
	session.pending[0].resolve(jwt('user_a'));
	assert.equal(await seed, 'app:user_a');

	assert.equal(await store.getToken({ session: null, userId: null }), null);

	const b = store.getToken({ session: session.object, userId: 'user_b' });
	assert.equal(session.pending.length, 2, 'user_b must refresh; user_a’s app token is gone');
	session.pending[1].resolve(jwt('user_b'));
	assert.equal(await b, 'app:user_b');
});

test('falls back to the Clerk JWT when the exchange is unavailable', async () => {
	for (const outcome of [Promise.resolve(null), Promise.reject(new Error('worker down'))]) {
		const session = fakeSession();
		const exchange = fakeExchange(() => outcome);
		const store = createTokenStore({ exchange: exchange.fn });

		const p = store.getToken({ session: session.object, userId: 'user_a' });
		session.pending[0].resolve(jwt('user_a'));
		assert.equal(await p, jwt('user_a'));
	}
});

test('a rejected Clerk refresh resolves null (never throws) and caches nothing', async () => {
	const session = fakeSession();
	const exchange = fakeExchange();
	const errors: unknown[] = [];
	const store = createTokenStore({ exchange: exchange.fn, onRefreshError: (e) => errors.push(e) });
	const input = { session: session.object, userId: 'user_a' };

	const failed = store.getToken(input);
	session.pending[0].reject(new Error('network'));
	assert.equal(await failed, null);
	assert.equal(errors.length, 1);

	const retry = store.getToken(input);
	assert.equal(session.pending.length, 2, 'nothing was cached — a retry refreshes again');
	session.pending[1].resolve(jwt('user_a'));
	assert.equal(await retry, 'app:user_a');
});

test('an app token inside its window is reused even when the Clerk JWT has expired', async () => {
	const session = fakeSession();
	const exchange = fakeExchange();
	let clock = Date.now();
	const store = createTokenStore({ exchange: exchange.fn, now: () => clock });
	const input = { session: session.object, userId: 'user_a' };

	const seed = store.getToken(input);
	session.pending[0].resolve(jwt('user_a'));
	await seed;
	clock += 2 * 60_000; // past the 60 s JWT, well inside the 15 min app token

	assert.equal(await store.getToken(input), 'app:user_a');
	assert.equal(session.pending.length, 1);
	assert.equal(exchange.calls.length, 1);
});

test('a settled refresh clears only its own slot', async () => {
	const session = fakeSession();
	const exchange = fakeExchange();
	const store = createTokenStore({ exchange: exchange.fn });

	const a = store.getToken({ session: session.object, userId: 'user_a' });
	const b = store.getToken({ session: session.object, userId: 'user_b' });
	session.pending[0].resolve(jwt('user_a'));
	await a; // user_a's finally runs here — it must not detach user_b's refresh

	const b2 = store.getToken({ session: session.object, userId: 'user_b' });
	assert.equal(session.pending.length, 2, 'user_b’s second call joins her in-flight refresh');
	session.pending[1].resolve(jwt('user_b'));
	assert.deepEqual(await Promise.all([b, b2]), ['app:user_b', 'app:user_b']);
});

test('jwtSub reads the subject and tolerates junk', () => {
	assert.equal(jwtSub(jwt('user_a')), 'user_a');
	assert.equal(jwtSub('not-a-jwt'), null);
	assert.equal(jwtSub('a.b.c'), null); // payload is not JSON
});
