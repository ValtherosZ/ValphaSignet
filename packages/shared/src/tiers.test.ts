import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIER_LIMITS, tierLimits, limitReachedMessage, aiQuotaReachedMessage } from './tiers.ts';
import { priceIdToTier } from './tiers.ts';

test('tierLimits returns the exact matrix for each status', () => {
	assert.deepEqual(tierLimits('free'), {
		positions: 5,
		watchlist: 3,
		alertRules: 3,
		aiChat: 5,
		aiFinancialAnalysis: 3,
		aiPortfolioAnalysis: 1,
		aiNewsAnalysis: 5
	});
	assert.deepEqual(tierLimits('premium'), {
		positions: 10,
		watchlist: 10,
		alertRules: 5,
		aiChat: 20,
		aiFinancialAnalysis: 20,
		aiPortfolioAnalysis: 5,
		aiNewsAnalysis: 30
	});
	assert.deepEqual(tierLimits('investor'), {
		positions: null,
		watchlist: null,
		alertRules: null,
		aiChat: null,
		aiFinancialAnalysis: 50,
		aiPortfolioAnalysis: 20,
		aiNewsAnalysis: 100
	});
});

test('tierLimits maps unknown/missing status to free', () => {
	assert.deepEqual(tierLimits('enterprise'), TIER_LIMITS.free);
	assert.deepEqual(tierLimits(null), TIER_LIMITS.free);
	assert.deepEqual(tierLimits(undefined), TIER_LIMITS.free);
});

test('limitReachedMessage contains the count and the Upgrade hook the client matches on', () => {
	for (const kind of ['positions', 'watchlist', 'alertRules'] as const) {
		const msg = limitReachedMessage(kind, 7);
		assert.ok(msg.includes('7'), `count missing: ${msg}`);
		assert.ok(msg.includes('Upgrade'), `"Upgrade" hook missing (limit-utils string-matches it): ${msg}`);
	}
});

test('aiQuotaReachedMessage carries the daily reset semantics and Upgrade hook', () => {
	for (const kind of ['aiChat', 'aiFinancialAnalysis', 'aiPortfolioAnalysis', 'aiNewsAnalysis'] as const) {
		const msg = aiQuotaReachedMessage(kind, 5);
		assert.ok(msg.includes('5'), `count missing: ${msg}`);
		assert.ok(msg.includes('Upgrade'), `"Upgrade" hook missing: ${msg}`);
		assert.ok(msg.includes('today'), `daily window not communicated: ${msg}`);
		assert.ok(msg.includes('resets'), `reset semantics missing: ${msg}`);
	}
});

test('priceIdToTier maps each live price id', () => {
	const ids = {
		premiumMonthly: 'price_premium_m',
		premiumYearly: 'price_premium_y',
		investorMonthly: 'price_investor_m',
		investorYearly: 'price_investor_y'
	};
	assert.equal(priceIdToTier(ids, 'price_premium_m'), 'premium');
	assert.equal(priceIdToTier(ids, 'price_premium_y'), 'premium');
	assert.equal(priceIdToTier(ids, 'price_investor_m'), 'investor');
	assert.equal(priceIdToTier(ids, 'price_investor_y'), 'investor');
	assert.equal(priceIdToTier(ids, 'price_unknown'), null);
	assert.equal(priceIdToTier(ids, ''), null);
	assert.equal(priceIdToTier(ids, null), null);
	assert.equal(priceIdToTier({}, 'price_premium_m'), null);
});
