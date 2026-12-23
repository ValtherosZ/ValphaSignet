import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCryptoSymbol, cryptoBase } from './symbols.ts';
// The three thin wrappers that used to be three different definitions.
import { isCryptoSymbol as pollingGate } from '../../../src/lib/market-hours.ts';
import { isCryptoSymbol as dialogHelper } from '../../../src/lib/config/crypto.ts';
import { isCryptoSymbol as gateway } from '../../../gateway/src/market-hours.ts';

const PAIRS = [
	'BTC-USD',
	'ETH-USD',
	'SOL-USD',
	'PEPE-USD',
	'1INCH-USD',
	'AVERYLONGTOKENNAME-USD',
	'ETH-USDT',
	'SOL-USDC',
	'BTC-PERP',
	'btc-usd',
	'AAPL',
	'MSFT',
	'TSLA',
	'SPY',
	'7203.T',
	'AIR.PA',
	'BRK.B',
	'USD',
	'USD-USD',
	'',
	'-USD',
	'BTC-',
	'BTC-USD-USD'
];

test('one definition decides for the app, the polling gate and the gateway', () => {
	for (const symbol of PAIRS) {
		assert.equal(pollingGate(symbol), isCryptoSymbol(symbol), `polling gate: ${symbol}`);
		assert.equal(dialogHelper(symbol), isCryptoSymbol(symbol), `dialog helper: ${symbol}`);
		assert.equal(gateway(symbol), isCryptoSymbol(symbol), `gateway: ${symbol}`);
	}
});

test('Yahoo pairs in every quote currency the app models are crypto; stocks are not', () => {
	for (const pair of ['BTC-USD', 'ETH-USDT', 'SOL-USDC', 'BTC-PERP', 'averylongtokenname-usd']) {
		assert.equal(isCryptoSymbol(pair), true, pair);
	}
	for (const symbol of ['AAPL', '7203.T', 'AIR.PA', 'BRK.B', 'SPY', '', '-USD', 'USD']) {
		assert.equal(isCryptoSymbol(symbol), false, symbol);
	}
	// The dialog's helper used to stop at a 10 character base.
	assert.equal(isCryptoSymbol('AVERYLONGTOKENNAME-USD'), true);
});

test('cryptoBase strips whichever quote currency the pair uses', () => {
	assert.equal(cryptoBase('BTC-USD'), 'BTC');
	assert.equal(cryptoBase('ETH-USDT'), 'ETH');
	assert.equal(cryptoBase('SOL-USDC'), 'SOL');
	// Not a pair: returned unchanged.
	assert.equal(cryptoBase('AAPL'), 'AAPL');
});
