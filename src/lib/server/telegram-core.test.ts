import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	maskChatId,
	buildAlertText,
	buildSendMessagePayload,
	extractLinkCode,
	isBotBlocked,
	chatIdFrom
} from './telegram-core.ts';

test('maskChatId hides the middle — chat ids never logged raw', () => {
	const CHAT = '987654321';
	const masked = maskChatId(CHAT);
	assert.ok(!masked.includes('76543'), 'middle digits not exposed');
	assert.equal(masked, '98••••321');
	assert.equal(maskChatId('123'), '•••');
});

test('alert text carries symbol, condition, price, range and insight', () => {
	const text = buildAlertText({
		symbol: 'AAPL',
		condition: 'crossed above $200',
		priceLabel: '$210.96',
		changePercent: 4.03,
		insight: 'Earnings beat drove the move.',
		dayLow: 205.1,
		dayHigh: 212.2
	});
	assert.ok(text.includes('AAPL ▲ crossed above $200'));
	assert.ok(text.includes('Price: $210.96 (+4.03% today)'));
	assert.ok(text.includes('Day range: $205.10 – $212.20'));
	assert.ok(text.includes('Earnings beat drove the move.'));
	assert.ok(text.includes('valphasignet.xyz'));
});

test('alert text renders without day range when OHLC missing', () => {
	const text = buildAlertText({
		symbol: 'BTC-USD',
		condition: 'falls below $60000',
		priceLabel: '$59,800.00',
		changePercent: -2.5,
		insight: 'Risk-off across crypto majors.'
	});
	assert.ok(!text.includes('Day range'));
	assert.ok(text.includes('▼'));
});

test('send payload targets the chat, plain text, previews disabled', () => {
	const payload = buildSendMessagePayload('123456789', 'hi') as any;
	assert.equal(payload.chat_id, '123456789');
	assert.equal(payload.text, 'hi');
	assert.equal(payload.link_preview_options.is_disabled, true);
	assert.equal(payload.parse_mode, undefined);
});

test('extractLinkCode accepts deep links and bare codes, rejects chatter', () => {
	assert.equal(extractLinkCode('/start 483920'), '483920');
	assert.equal(extractLinkCode('483920'), '483920');
	assert.equal(extractLinkCode('/start'), null);
	assert.equal(extractLinkCode('hello'), null);
	assert.equal(extractLinkCode(undefined), null);
	assert.equal(extractLinkCode('/start 12345'), null);
});

test('block detection + chat id resolution', () => {
	assert.equal(isBotBlocked({ my_chat_member: { new_chat_member: { status: 'kicked' } } }), true);
	assert.equal(isBotBlocked({ my_chat_member: { new_chat_member: { status: 'member' } } }), false);
	assert.equal(isBotBlocked({}), false);

	assert.equal(chatIdFrom({ message: { chat: { id: 42 } } }), '42');
	assert.equal(chatIdFrom({ my_chat_member: { from: { id: 99 } } }), '99');
	assert.equal(chatIdFrom({}), null);
});
