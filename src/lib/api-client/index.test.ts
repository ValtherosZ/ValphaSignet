import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from './index.ts';

// Transport behavior is fetch-dependent (browser/worker contexts); what is
// testable in plain node is the error contract everything depends on.

test('ApiError carries status, message, and body', () => {
	const body = { error: 'forbidden' };
	const e = new ApiError(403, 'forbidden', body);
	assert.equal(e.status, 403);
	assert.equal(e.message, 'forbidden');
	assert.equal(e.body, body);
	assert.equal(e.name, 'ApiError');
	assert.ok(e instanceof Error);
});

test('ApiError works standalone for caught-transport rethrows', () => {
	const e = new ApiError(429, 'Too Many Requests');
	assert.equal(String(e).startsWith('ApiError: Too Many Requests'), true);
});
