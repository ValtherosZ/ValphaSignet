import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	normalizePhone,
	maskPhone,
	buildPriceAlertPayload,
	buildVerificationCodePayload
} from './whatsapp-core.ts';

test('normalizePhone accepts international formats', () => {
	assert.equal(normalizePhone('+66812345678'), '+66812345678');
	assert.equal(normalizePhone('+1 (555) 672-0857'), '+15556720857');
	assert.equal(normalizePhone('  +66-81-234-5678 '), '+66812345678');
	assert.equal(normalizePhone('0066812345678'), '+66812345678');
});

test('normalizePhone converts Thai local numbers to +66', () => {
	assert.equal(normalizePhone('0812345678'), '+66812345678');
	assert.equal(normalizePhone('081 234 5678'), '+66812345678');
});

test('normalizePhone rejects garbage', () => {
	assert.equal(normalizePhone(''), null);
	assert.equal(normalizePhone('abc'), null);
	assert.equal(normalizePhone('12345'), null); // too short once + is required
	assert.equal(normalizePhone('+66'), null);
	assert.equal(normalizePhone('66812345678'), null); // no + and doesn't start 0 → reject
});

test('maskPhone hides the middle — PII never logged raw', () => {
	const PHONE = '+66812345678';
	const masked = maskPhone(PHONE);
	assert.ok(!masked.includes('8123456'), 'middle digits not exposed');
	assert.equal(masked, '+66•••••5678');
	assert.equal(maskPhone('123'), '•••');
});

test('price alert payload fills 5 body params in order (no header component)', () => {
	const payload = buildPriceAlertPayload('+66812345678', {
		symbol: 'AAPL',
		condition: 'crossed above $200',
		priceLabel: '$210.96',
		changeLabel: '+4.03%',
		insight: 'Earnings beat drove the move.'
	}) as any;
	assert.equal(payload.template.name, 'valpha_price_alert');
	assert.equal(payload.to, '+66812345678');
	assert.equal(payload.template.components.length, 1);
	assert.equal(payload.template.components[0].type, 'body');
	const bodyParams = payload.template.components[0].parameters;
	assert.equal(bodyParams.length, 5);
	assert.deepEqual(
		bodyParams.map((p: any) => p.text),
		['AAPL', 'crossed above $200', '$210.96', '+4.03%', 'Earnings beat drove the move.']
	);
});

test('verification payload carries exactly one body param', () => {
	const payload = buildVerificationCodePayload('+66812345678', '123456') as any;
	assert.equal(payload.template.name, 'valpha_otp');
	assert.equal(payload.template.components[0].parameters[0].text, '123456');
	assert.equal(payload.template.components.length, 1);
});
