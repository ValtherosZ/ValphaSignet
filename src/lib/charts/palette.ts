/**
 * Fixed hex palette for chart components.
 *
 * SVG presentation attributes can't resolve CSS `var()` (renders black), and
 * oklch tokens from globals.css add browser-support variables when set as
 * attributes. These literal hexes are deterministic everywhere — DOM styles
 * and SVG attributes alike — and stay close to the brand palette
 * (DESIGN.md: teal #14b8a6, amber, red #ef4444).
 */

/** Allocation donut/bars: Stocks · ETFs · Crypto. */
export const ALLOCATION_COLORS = ['#14b8a6', '#f59e0b', '#0ea5e9'] as const;

/** Sector day-change: gain / loss — mirrors the theme's RGB --lc-up/--lc-down
 *  tokens exactly (same teal/red as the candlesticks). */
export const SECTOR_GAIN = '#14b8a6';
export const SECTOR_LOSS = '#ef4444';

/** Analyst ratings: Strong Buy → Strong Sell. */
export const RATING_COLORS = ['#10b981', '#f59e0b', '#6366f1', '#e11d48', '#ef4444'] as const;

/** Chart chrome (landing grammar): line, hairline grid, muted labels. */
export const CHROME = {
	line: '#14b8a6',
	hairline: '#e2e8f0',
	muted: '#94a3b8',
	negative: '#ef4444'
} as const;
