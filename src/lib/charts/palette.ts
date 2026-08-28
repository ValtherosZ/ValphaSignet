/**
 * Fixed hex palette for chart components.
 *
 * Two @tanstack/charts / SVG gotchas:
 * 1. A string `fill` mark option is a CONSTANT color, not a field reference —
 *    per-datum colors must use a function accessor: `fill: (d) => d.fill`.
 *    Passing the field name as a string sets every arc to that invalid color
 *    (e.g. fill="fill"), which browsers render as black.
 * 2. SVG presentation attributes can't resolve CSS `var()` or oklch tokens,
 *    so colors must be literal hex.
 *
 * Hexes stay theme-exact: --chart-1/2/3 and --lc-up/--lc-down from
 * globals.css (DESIGN.md: teal #14b8a6, golden amber #ffaa00, red #ef4444).
 */

/** Allocation donut/bars: Stocks · ETFs · Crypto. Theme-exact --chart-1/2/3:
 *  teal-400, golden amber #FFAA00 (oklch(0.80 0.16 75)), teal-600. */
export const ALLOCATION_COLORS = ['#14b8a6', '#ffaa00', '#0d9488'] as const;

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
