import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCombo, matchCombo, type KeyEventLike } from './keymap.ts';

function key(
	over: Partial<KeyEventLike> & { key: string }
): KeyEventLike {
	return {
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		altKey: false,
		...over
	};
}

// --- parseCombo ---------------------------------------------------------

test('parseCombo: bare letter', () => {
	const s = parseCombo('k');
	assert.equal(s.key, 'k');
	assert.equal(s.mod, false);
	assert.equal(s.ctrl, false);
	assert.equal(s.shift, false);
	assert.equal(s.alt, false);
});

test('parseCombo: Mod+K sets mod flag only', () => {
	const s = parseCombo('Mod+K');
	assert.equal(s.key, 'k');
	assert.equal(s.mod, true);
	assert.equal(s.ctrl, false);
	assert.equal(s.meta, false);
});

test('parseCombo: aliases resolve (Cmd/Super->meta, Ctrl->control, Opt->alt, Esc->escape, Space, arrows)', () => {
	assert.equal(parseCombo('Cmd+K').meta, true);
	assert.equal(parseCombo('Super+K').meta, true);
	assert.equal(parseCombo('Ctrl+K').ctrl, true);
	assert.equal(parseCombo('Opt+K').alt, true);
	assert.equal(parseCombo('Esc').key, 'escape');
	assert.equal(parseCombo('Space').key, ' ');
	assert.equal(parseCombo('Up').key, 'arrowup');
	assert.equal(parseCombo('Plus').key, '+');
});

test('parseCombo: Shift+Letter drops to lowercase key', () => {
	const s = parseCombo('Shift+S');
	assert.equal(s.key, 's');
	assert.equal(s.shift, true);
});

test('parseCombo: two non-modifier tokens invalidate the combo', () => {
	const s = parseCombo('A+B');
	assert.equal(s.key, '');
});

test('parseCombo: is case-insensitive and trims whitespace', () => {
	const s = parseCombo('  mod + shift + s  ');
	assert.equal(s.mod, true);
	assert.equal(s.shift, true);
	assert.equal(s.key, 's');
});

// --- matchCombo ---------------------------------------------------------

test('matchCombo: Mod+K fires on Cmd+K for mac, Ctrl+K for non-mac', () => {
	const spec = parseCombo('Mod+K');
	assert.equal(matchCombo(spec, key({ key: 'k', metaKey: true }), true), true);
	assert.equal(matchCombo(spec, key({ key: 'k', ctrlKey: true }), false), true);
});

test('matchCombo: Mod+K does NOT fire with the wrong platform modifier', () => {
	const spec = parseCombo('Mod+K');
	assert.equal(matchCombo(spec, key({ key: 'k', ctrlKey: true }), true), false); // mac wants meta
	assert.equal(matchCombo(spec, key({ key: 'k', metaKey: true }), false), false); // win wants ctrl
});

test('matchCombo: Mod+K rejects extra non-platform modifier', () => {
	const spec = parseCombo('Mod+K');
	// mac: Cmd+Ctrl+K should not match Mod+K
	assert.equal(matchCombo(spec, key({ key: 'k', metaKey: true, ctrlKey: true }), true), false);
});

test('matchCombo: exact modifiers for non-Mod bindings', () => {
	const spec = parseCombo('Shift+S');
	assert.equal(matchCombo(spec, key({ key: 'S', shiftKey: true }), true), true);
	assert.equal(matchCombo(spec, key({ key: 's' }), true), false); // missing shift
	assert.equal(matchCombo(spec, key({ key: 'S', shiftKey: true, ctrlKey: true }), true), false);
});

test('matchCombo: bare key requires no modifiers', () => {
	const spec = parseCombo('s');
	assert.equal(matchCombo(spec, key({ key: 's' }), true), true);
	assert.equal(matchCombo(spec, key({ key: 's', ctrlKey: true }), true), false);
});

test('matchCombo: Escape matches event.key "Escape"', () => {
	const spec = parseCombo('Escape');
	assert.equal(matchCombo(spec, key({ key: 'Escape' }), true), true);
	assert.equal(matchCombo(spec, key({ key: 'Escape', metaKey: true }), true), false);
});

test('matchCombo: invalid combo (empty key) never matches', () => {
	const spec = parseCombo('A+B');
	assert.equal(matchCombo(spec, key({ key: 'a' }), true), false);
});
