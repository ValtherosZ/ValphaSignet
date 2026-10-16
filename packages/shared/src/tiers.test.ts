import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	TIER_LIMITS,
	tierLimits,
	limitReachedMessage,
	aiQuotaReachedMessage,
	aiBudgetReachedMessage,
	THB_PER_USD,
	AI_RATE_PER_MIN,
	usdToThb,
	thbToUsd
} from './tiers.ts';
import { priceIdToTier } from './tiers.ts';

test('tierLimits returns the exact matrix for each status', () => {
	assert.deepEqual(tierLimits('free'), {
		positions: 5,
		watchlist: 3,
		alertRules: 3,
		lineAlertRules: 1,
		emailAlertRules: 3,
		whatsappAlertRules: 1,
		aiChat: 5,
		aiFinancialAnalysis: 3,
		aiPortfolioAnalysis: 1,
		aiNewsAnalysis: 5,
		aiBudgetThb: 50,
		alertEmailsPerDay: 1,
		lineAlertsPerDay: 1,
		whatsappAlertsPerDay: 1
	});
	assert.deepEqual(tierLimits('premium'), {
		positions: 10,
		watchlist: 10,
		alertRules: 5,
		lineAlertRules: null,
		emailAlertRules: null,
		whatsappAlertRules: null,
		aiChat: 20,
		aiFinancialAnalysis: 20,
		aiPortfolioAnalysis: 5,
		aiNewsAnalysis: 30,
		aiBudgetThb: 200,
		alertEmailsPerDay: 5,
		lineAlertsPerDay: 5,
		whatsappAlertsPerDay: 5
	});
	assert.deepEqual(tierLimits('investor'), {
		positions: null,
		watchlist: null,
		alertRules: 10,
		lineAlertRules: null,
		emailAlertRules: null,
		whatsappAlertRules: null,
		aiChat: null,
		aiFinancialAnalysis: 50,
		aiPortfolioAnalysis: 20,
		aiNewsAnalysis: 100,
		aiBudgetThb: null,
		alertEmailsPerDay: 10,
		lineAlertsPerDay: 10,
		whatsappAlertsPerDay: 10
	});
});

test('alert email daily caps escalate monotonically with tier', () => {
	assert.ok(TIER_LIMITS.free.lineAlertsPerDay < TIER_LIMITS.premium.lineAlertsPerDay);
	assert.ok(TIER_LIMITS.premium.lineAlertsPerDay < TIER_LIMITS.investor.lineAlertsPerDay);
	// Free tier shape: total 3 rules, at most 1 with LINE, email-only users
	// may spend all 3 slots on email (1 LINE + 3 email = 4 must NOT fit).
	assert.ok(TIER_LIMITS.free.lineAlertRules! <= 1);
	assert.ok(TIER_LIMITS.free.emailAlertRules! >= TIER_LIMITS.free.alertRules!);
	assert.ok(TIER_LIMITS.free.alertEmailsPerDay < TIER_LIMITS.premium.alertEmailsPerDay);
	assert.ok(TIER_LIMITS.premium.alertEmailsPerDay < TIER_LIMITS.investor.alertEmailsPerDay);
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

test('aiBudgetReachedMessage carries the THB figures and Upgrade hook, no reset promise', () => {
	const msg = aiBudgetReachedMessage(50, 50);
	assert.ok(msg.includes('50.00'), `THB figures missing: ${msg}`);
	assert.ok(msg.includes('Upgrade'), `"Upgrade" hook missing: ${msg}`);
	assert.ok(!msg.toLowerCase().includes('resets'), `must not promise a reset (lifetime budget): ${msg}`);
});

test('THB↔USD helpers round-trip at the configured rate', () => {
	assert.equal(THB_PER_USD, 35);
	assert.equal(typeof AI_RATE_PER_MIN, 'number');
	assert.ok(AI_RATE_PER_MIN > 0);
	assert.equal(usdToThb(1), 35);
	assert.equal(Math.round(thbToUsd(usdToThb(1.23)) * 100) / 100, 1.23);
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
