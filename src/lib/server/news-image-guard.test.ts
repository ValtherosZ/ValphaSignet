import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
	safeImageUrl,
	isServableImageType,
	readUpTo,
	MAX_IMAGE_BYTES
} from './news-image-guard.ts';

test('a provider thumbnail is allowed through', () => {
	assert.equal(safeImageUrl('https://s.yimg.com/uu/api/res/1.0/a.jpg')?.hostname, 's.yimg.com');
	assert.equal(safeImageUrl('https://media.example.test/photo?id=1&x=2')?.hostname, 'media.example.test');
});

test('only https URLs are fetched', () => {
	for (const url of ['http://s.yimg.com/a.jpg', 'ftp://s.yimg.com/a.jpg', 'file:///etc/passwd', 'data:image/png;base64,AAAA']) {
		assert.equal(safeImageUrl(url), null, url);
	}
	assert.equal(safeImageUrl('not a url'), null);
	assert.equal(safeImageUrl(''), null);
});

test('every IP literal is refused, whatever its notation', () => {
	// The old block list matched dotted private ranges only.
	for (const url of [
		'https://127.0.0.1/x',
		'https://2130706433/x', // decimal 127.0.0.1
		'https://0x7f.1/x', // hex
		'https://0177.0.0.1/x', // octal
		'https://0/x',
		'https://[::1]/x', // IPv6 loopback
		'https://[::ffff:127.0.0.1]/x', // IPv4-mapped IPv6
		'https://[fe80::1]/x', // link-local
		'https://8.8.8.8/x' // a public one is no news host either
	]) {
		assert.equal(safeImageUrl(url), null, url);
	}
});

test('private, loopback and link-local hosts are refused, with or without a trailing dot', () => {
	for (const url of [
		'https://localhost/x',
		'https://localhost./x',
		'https://LOCALHOST/x',
		'https://api.localhost/x',
		'https://10.0.0.5/x',
		'https://192.168.1.1/x',
		'https://172.16.0.1/x',
		'https://172.31.255.254/x',
		'https://169.254.169.254/latest/meta-data/', // cloud metadata
		'https://metadata.internal/x',
		'https://printer.local/x'
	]) {
		assert.equal(safeImageUrl(url), null, url);
	}
	// A name that merely contains one of these words is fine: the rules match
	// whole hosts and suffixes, not substrings.
	assert.ok(safeImageUrl('https://my-localhost-notes.example.com/x'));
	assert.ok(safeImageUrl('https://internal.example.com/x'));
});

test('a URL with credentials is refused', () => {
	assert.equal(safeImageUrl('https://user:pass@s.yimg.com/a.jpg'), null);
	assert.equal(safeImageUrl('https://s.yimg.com@127.0.0.1/a.jpg'), null);
});

test('only raster image types are served — never SVG or HTML', () => {
	for (const type of ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif', 'IMAGE/JPEG; charset=utf-8']) {
		assert.equal(isServableImageType(type), true, type);
	}
	// An SVG runs script when opened on the app's origin.
	for (const type of ['image/svg+xml', 'text/html', 'application/json', 'image/x-icon', '', null, undefined]) {
		assert.equal(isServableImageType(type), false, String(type));
	}
});

function streamOf(...chunks: Array<[number, number] | number>): ReadableStream<Uint8Array> {
	const parts = chunks.map((c) => (typeof c === 'number' ? new Uint8Array(c) : new Uint8Array(c[1]).fill(c[0])));
	return new ReadableStream({
		start(controller) {
			for (const p of parts) controller.enqueue(p);
			controller.close();
		}
	});
}

test('readUpTo returns the whole body when it fits', async () => {
	const body = await readUpTo(streamOf([7, 3], [9, 2]), 10);
	assert.ok(body instanceof Uint8Array);
	assert.deepEqual(Array.from(body), [7, 7, 7, 9, 9]);
	const empty = await readUpTo(null, 10);
	assert.ok(empty instanceof Uint8Array);
	assert.deepEqual(Array.from(empty), []);
});

test('readUpTo refuses a body larger than the cap', async () => {
	assert.equal(await readUpTo(streamOf(4, 4), 7), null);
	assert.equal(await readUpTo(streamOf(MAX_IMAGE_BYTES + 1), MAX_IMAGE_BYTES), null);
});
