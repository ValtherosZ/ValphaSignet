<script lang="ts">
	import { renderHtml } from '@tanstack/markdown';

	/**
	 * Renders AI chat output as safe Markdown while it streams.
	 * Uses @tanstack/markdown's HTML renderer: raw HTML is escaped, executable
	 * URL schemes (javascript:) are stripped, and only the documented syntax
	 * profile (headings, emphasis, lists, tables, code, links) renders — so
	 * {@html} injection is safe by design. Reparsing the accumulated string
	 * per render is the library's intended streaming profile (answers are
	 * small; completed blocks stay stable).
	 */
	let { text = '' }: { text?: string } = $props();

	const html = $derived.by(() => {
		const src = text || '';
		if (!src) return '';
		try {
			return renderHtml(src);
		} catch {
			// Incomplete/odd syntax mid-stream — fall back to escaped text next tick.
			return '';
		}
	});
</script>

{#if html}
	<div class="chat-md">{@html html}</div>
{:else}
	<div class="chat-md whitespace-pre-wrap">{text}</div>
{/if}

<style>
	/* Chat-scoped Markdown typography — built from the app's design tokens.
	   TanStack Markdown escapes raw HTML, so {@html} here is safe. */
	.chat-md :global(h1),
	.chat-md :global(h2),
	.chat-md :global(h3),
	.chat-md :global(h4) {
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.35;
		margin: 0.75rem 0 0.35rem;
	}
	.chat-md :global(h1):first-child,
	.chat-md :global(h2):first-child,
	.chat-md :global(h3):first-child {
		margin-top: 0;
	}
	.chat-md :global(p) {
		margin: 0.4rem 0;
	}
	.chat-md :global(p:first-child) {
		margin-top: 0;
	}
	.chat-md :global(p:last-child) {
		margin-bottom: 0;
	}
	.chat-md :global(ul),
	.chat-md :global(ol) {
		margin: 0.35rem 0;
		padding-left: 1.15rem;
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}
	.chat-md :global(li) {
		margin: 0;
	}
	.chat-md :global(strong) {
		font-weight: 600;
	}
	.chat-md :global(code) {
		background: color-mix(in srgb, var(--primary) 14%, transparent);
		border-radius: 0.25rem;
		padding: 0.05rem 0.3rem;
		font-size: 0.8125rem;
		font-family: var(--font-mono, ui-monospace, monospace);
	}
	.chat-md :global(pre) {
		background: color-mix(in srgb, var(--foreground) 5%, transparent);
		border: 1px solid var(--border);
		border-radius: 0.5rem;
		padding: 0.6rem 0.75rem;
		overflow-x: auto;
		margin: 0.45rem 0;
	}
	.chat-md :global(pre code) {
		background: transparent;
		padding: 0;
		font-size: 0.8125rem;
	}
	.chat-md :global(table) {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.8125rem;
		margin: 0.5rem 0;
	}
	.chat-md :global(th),
	.chat-md :global(td) {
		border: 1px solid var(--border);
		padding: 0.3rem 0.5rem;
		text-align: left;
	}
	.chat-md :global(th) {
		background: color-mix(in srgb, var(--foreground) 6%, transparent);
		font-weight: 600;
	}
	.chat-md :global(a) {
		color: var(--primary);
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.chat-md :global(blockquote) {
		border-left: 3px solid var(--primary);
		padding-left: 0.6rem;
		margin: 0.4rem 0;
		color: color-mix(in srgb, var(--muted-foreground) 55%, var(--foreground));
	}
	.chat-md :global(hr) {
		border: 0;
		border-top: 1px solid var(--border);
		margin: 0.6rem 0;
	}
</style>
