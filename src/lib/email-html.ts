/**
 * HTML fragments for transactional email that embed text the app does not
 * control — AI output and provider data. Kept free of env/server imports so
 * the escaping is unit-tested (email-html.test.ts).
 */

/** Escape untrusted text (AI output, provider headlines, sources, URLs) for HTML markup. */
export function escHtml(v: unknown): string {
	return String(v ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&#39;');
}

/**
 * Convert the AI briefing (markdown-ish) to styled HTML for email (light theme).
 *
 * The briefing is model output built from market data and news headlines, so
 * every text segment is treated as untrusted and escaped. It used to be
 * interpolated raw: a headline or a model slip containing markup landed in the
 * email as live HTML.
 */
export function renderBriefingHtml(briefing: string): string {
	const lines = briefing.split('\n').filter((l) => l.trim());
	const html: string[] = [];
	let inList = false;
	for (const line of lines) {
		const trimmed = line.trim();
		if (trimmed.startsWith('## ')) {
			if (inList) {
				html.push('</ul>');
				inList = false;
			}
			html.push(
				`<p style="font-size:12px;font-weight:700;color:#0f4d56;text-transform:uppercase;letter-spacing:.5px;margin:16px 0 6px">${escHtml(trimmed.slice(3))}</p>`
			);
		} else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
			if (!inList) {
				html.push('<ul style="margin:0;padding:0;list-style:none">');
				inList = true;
			}
			html.push(
				`<li style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 6px;padding-left:14px;position:relative"><span style="position:absolute;left:0;color:#2e8d90">•</span>${escHtml(trimmed.slice(2))}</li>`
			);
		} else if (trimmed) {
			if (inList) {
				html.push('</ul>');
				inList = false;
			}
			html.push(`<p style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 8px">${escHtml(trimmed)}</p>`);
		}
	}
	if (inList) html.push('</ul>');
	return html.join('\n');
}
