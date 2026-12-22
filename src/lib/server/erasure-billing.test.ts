import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancelBeforeErasure, type SubscriptionCanceller } from './erasure-billing.ts';

const canceller = (behaviour: 'ok' | 'missing' | 'down'): SubscriptionCanceller => ({
	subscriptions: {
		cancel: async (id: string) => {
			assert.equal(id, 'sub_123', 'cancels exactly the stored subscription id');
			if (behaviour === 'missing') throw Object.assign(new Error('No such subscription'), { code: 'resource_missing' });
			if (behaviour === 'down') throw Object.assign(new Error('Stripe 500'), { code: 'api_error' });
			return { id };
		}
	}
});

test('a cancelled subscription opens the gate', async () => {
	assert.deepEqual(await cancelBeforeErasure('sub_123', canceller('ok'), () => {}), { ok: true, cancelled: true });
});

test('a subscription Stripe no longer knows about has nothing left to bill', async () => {
	assert.deepEqual(await cancelBeforeErasure('sub_123', canceller('missing'), () => {}), { ok: true, cancelled: true });
});

test('a failed cancel is a hard stop (the user is never erased while still billed)', async () => {
	const logged: string[] = [];
	const gate = await cancelBeforeErasure('sub_123', canceller('down'), (m) => logged.push(m));
	assert.equal(gate.ok, false);
	assert.equal((gate as { status: number }).status, 502);
	assert.deepEqual(logged, ['stripe cancel failed:'], 'the failure is logged for support');
});

test('unconfigured Stripe is a hard stop too', async () => {
	const logged: string[] = [];
	const gate = await cancelBeforeErasure('sub_123', null, (m) => logged.push(m));
	assert.equal(gate.ok, false);
	assert.equal((gate as { status: number }).status, 503);
	assert.equal(logged.length, 1);
});

test('a rejected network error (no code) is a hard stop, not "already gone"', async () => {
	const gate = await cancelBeforeErasure('sub_123', { subscriptions: { cancel: () => Promise.reject(new Error('ECONNRESET')) } }, () => {});
	assert.equal(gate.ok, false);
});
