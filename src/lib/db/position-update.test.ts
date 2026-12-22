import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePositionUpdate } from './position-update.ts';

test('accepts a valid edit and passes only the validated fields through', () => {
	const r = parsePositionUpdate('asset-1', { quantity: 10, average_cost: 0 });
	assert.ok(r.ok);
	assert.equal(r.id, 'asset-1');
	assert.deepEqual(r.updates, { quantity: 10, average_cost: 0 });
});

test('accepts the optional fields, including null to clear them', () => {
	const r = parsePositionUpdate('asset-1', {
		strategy_id: null,
		stop_loss: 12.5,
		take_profit: 20,
		notes: 'scale out at earnings'
	});
	assert.ok(r.ok);
	assert.equal(r.updates.stop_loss, 12.5);
	assert.equal(r.updates.strategy_id, null);
});

test('rejects a quantity that is not above zero (a negative one used to credit cash)', () => {
	for (const quantity of [-5, 0, NaN, Infinity, '10', null, undefined]) {
		const r = parsePositionUpdate('asset-1', { quantity });
		assert.equal(r.ok, false, `quantity ${String(quantity)} must be rejected`);
		assert.match((r as { error: string }).error, /quantity/i);
	}
});

test('rejects a cost below zero or a non-number', () => {
	for (const average_cost of [-0.01, NaN, Infinity, '5', null]) {
		assert.equal(parsePositionUpdate('asset-1', { average_cost }).ok, false);
	}
	assert.ok(parsePositionUpdate('asset-1', { average_cost: 0 }).ok, 'a zero cost is a valid free position');
});

test('rejects every column that is not editable', () => {
	// These used to go straight into the row update — rewriting the owner
	// moved the position into another user's account.
	for (const key of ['user_id', 'symbol', 'is_active', 'id', 'created_at', 'pnl']) {
		const r = parsePositionUpdate('asset-1', { [key]: 'anything' });
		assert.equal(r.ok, false, `${key} must not be editable`);
	}
});

test('rejects junk in the optional fields', () => {
	for (const updates of [
		{ strategy_id: 42 },
		{ strategy_id: '' },
		{ stop_loss: 0 },
		{ take_profit: -1 },
		{ notes: 7 }
	]) {
		assert.equal(parsePositionUpdate('asset-1', updates).ok, false);
	}
});

test('rejects a missing id and a non-object payload', () => {
	assert.equal(parsePositionUpdate(undefined, { quantity: 1 }).ok, false);
	assert.equal(parsePositionUpdate('', { quantity: 1 }).ok, false);
	assert.equal(parsePositionUpdate('asset-1', null).ok, false);
	assert.equal(parsePositionUpdate('asset-1', undefined).ok, false);
	assert.equal(parsePositionUpdate('asset-1', [1, 2]).ok, false);
	assert.equal(parsePositionUpdate('asset-1', 'quantity=1').ok, false);
});
