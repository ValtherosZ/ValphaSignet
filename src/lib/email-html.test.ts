import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escHtml, renderBriefingHtml } from './email-html.ts';

test('escHtml neutralises every character that can open markup', () => {
	assert.equal(escHtml(`<a href="x" onclick='y'>&`), '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;');
	assert.equal(escHtml(null), '');
	assert.equal(escHtml(undefined), '');
	assert.equal(escHtml(0), '0');
});

test('plain briefing text keeps its structure (headings, bullets, paragraphs)', () => {
	const out = renderBriefingHtml('## Outlook\n- Tech leads\n- Rates steady\n\nWrap-up text here.');
	assert.match(out, /margin:16px 0 6px">Outlook<\/p>/);
	assert.match(out, /<li [^>]*><span[^>]*>•<\/span>Tech leads<\/li>/);
	assert.match(out, /•<\/span>Rates steady<\/li>/);
	assert.match(out, /margin:0 0 8px">Wrap-up text here\.<\/p>/);
});

test('markup inside the AI briefing renders as text, never as live HTML', () => {
	// The briefing is model output built from news headlines — treat it as hostile.
	const out = renderBriefingHtml(
		[
			'## <img src=x onerror="alert(1)">',
			'- Headline: <a href="https://evil.example">Read more</a>',
			'<script>alert(document.cookie)</script>',
			'AT&T <b>beats</b> & "beats" estimates \'again\''
		].join('\n')
	);

	assert.ok(!/<script|<img|<a href="https:\/\/evil|onerror="alert/.test(out), 'no attacker markup survives');
	assert.match(out, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
	assert.match(out, /&lt;a href=&quot;https:\/\/evil\.example&quot;&gt;Read more&lt;\/a&gt;/);
	assert.match(out, /&lt;script&gt;alert\(document\.cookie\)&lt;\/script&gt;/);
	assert.match(out, /AT&amp;T &lt;b&gt;beats&lt;\/b&gt; &amp; &quot;beats&quot; estimates &#39;again&#39;/);
});

test('the structure of the briefing is still decided by its own markdown markers', () => {
	// A line that merely contains "## " mid-sentence is a paragraph, not a heading.
	const out = renderBriefingHtml('Equities rose; ## not a heading');
	assert.equal(out, '<p style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 8px">Equities rose; ## not a heading</p>');
	assert.equal(renderBriefingHtml(''), '');
	assert.equal(renderBriefingHtml('  \n\n '), '');
});
