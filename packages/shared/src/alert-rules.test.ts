import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	parseAlertRuleCreate,
	parseAlertRuleUpdate,
	isInvestorOnlyAlertMetric,
	INVESTOR_ONLY_ALERT_METRICS,
	INVESTOR_ONLY_METRIC_MESSAGE
} from './alert-rules.ts';

const validCreate = {
	symbol: 'NVDA',
	metric: 'price',
	operator: 'crosses_above',
	threshold: 100
};

// ---- parseAlertRuleCreate ----
test('create: applies documented defaults (channels, cooldown)', () => {
	const out = parseAlertRuleCreate(validCreate);
	assert.deepEqual(out, {
		symbol: 'NVDA',
		metric: 'price',
		operator: 'crosses_above',
		threshold: 100,
		channels: ['in_app'],
		cooldown_minutes: 60,
		one_shot: false
	});
});
test('create: filters channels to the known set and rejects empty results', () => {
	const out = parseAlertRuleCreate({ ...validCreate, channels: ['in_app', 'sms', 'line'] });
	assert.deepEqual(out?.channels, ['in_app', 'line']);
	assert.equal(parseAlertRuleCreate({ ...validCreate, channels: ['sms'] }), null);
});
test('create: rejects invalid payloads', () => {
	assert.equal(parseAlertRuleCreate(null), null);
	assert.equal(parseAlertRuleCreate({ ...validCreate, metric: 'vibes' }), null);
	assert.equal(parseAlertRuleCreate({ ...validCreate, operator: 'near' }), null);
	assert.equal(parseAlertRuleCreate({ ...validCreate, threshold: 'high' }), null);
	assert.equal(parseAlertRuleCreate({ ...validCreate, symbol: '' }), null);
});

// ---- parseAlertRuleUpdate (the runtime whitelist) ----
test('update: keeps whitelisted fields with valid types', () => {
	const out = parseAlertRuleUpdate({
		id: 'rule_123',
		updates: { is_active: false, threshold: 42, operator: 'gt', channels: ['email'], cooldown_minutes: 5 }
	});
	assert.deepEqual(out, {
		id: 'rule_123',
		updates: { is_active: false, threshold: 42, operator: 'gt', channels: ['email'], cooldown_minutes: 5 }
	});
});
test('update: DROPS unknown fields (the security whitelist from #86)', () => {
	const out = parseAlertRuleUpdate({
		id: 'rule_123',
		updates: { user_id: 'someone-else', is_admin: true, threshold: 42 }
	});
	assert.deepEqual(out?.updates, { threshold: 42 });
});
test('update: rejects no-id or nothing-valid', () => {
	assert.equal(parseAlertRuleUpdate({ id: '', updates: { threshold: 1 } }), null);
	assert.equal(parseAlertRuleUpdate({ id: 'x', updates: { user_id: 'y' } }), null);
	assert.equal(parseAlertRuleUpdate(null), null);
});

test('the parser accepts Investor-only metrics: the tier gate is the API job', () => {
	// This is why both runtimes must check `isInvestorOnlyAlertMetric` — a
	// free user can send this payload directly.
	assert.ok(parseAlertRuleCreate({ ...validCreate, metric: 'rsi' }));
	assert.ok(parseAlertRuleCreate({ ...validCreate, metric: 'pe_ratio' }));
});

test('Investor-only metrics are exactly RSI and P/E', () => {
	assert.deepEqual([...INVESTOR_ONLY_ALERT_METRICS], ['rsi', 'pe_ratio']);
	assert.equal(isInvestorOnlyAlertMetric('rsi'), true);
	assert.equal(isInvestorOnlyAlertMetric('pe_ratio'), true);
	for (const metric of ['price', 'volume', 'market_cap', 'dividend_yield', 'change_percent', '']) {
		assert.equal(isInvestorOnlyAlertMetric(metric), false, metric);
	}
	// The client shows its upgrade prompt by matching on this word.
	assert.match(INVESTOR_ONLY_METRIC_MESSAGE, /upgrade/i);
});
