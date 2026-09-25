/**
 * Locale-aware formatters for currency / date / number that respect the
 * user's selected UI language. Replaces the ~35 hardcoded `'en-US'` calls
 * scattered across chart components.
 *
 * Thai (th-TH) locale uses Buddhist calendar dates (2569 instead of 2026)
 * — if you want Gregorian for both languages, use `formatDateGregorian`.
 *
 * Currency defaults to USD; pass a display `currency` (with an amount
 * converted via `convertUsd` from `$lib/fx`) to render THB/EUR/etc.
 * th-TH locale just changes the digit grouping.
 */
import type { Lang } from './translations';

const LOCALE: Record<Lang, string> = {
	en: 'en-US',
	th: 'th-TH'
};

/** Locale string for Intl APIs. */
export function locale(lang: Lang): string {
	return LOCALE[lang] ?? 'en-US';
}

/** Currency formatter — USD by default; pass `currency` to render a display currency. */
export function formatCurrency(
	amount: number,
	lang: Lang,
	opts: Intl.NumberFormatOptions = {},
	currency = 'USD'
): string {
	return amount.toLocaleString(locale(lang), {
		style: 'currency',
		currency,
		maximumFractionDigits: 0,
		...opts
	});
}

/** Compact currency — $1.2K, $3.4M. Useful for axis ticks. */
export function formatCurrencyCompact(amount: number, lang: Lang, currency = 'USD'): string {
	return amount.toLocaleString(locale(lang), {
		style: 'currency',
		currency,
		notation: 'compact',
		maximumFractionDigits: 1
	});
}

/**
 * Short date — "Apr 6" (en) / "6 เม.ย." (th). For axis ticks + footers.
 */
export function formatDateShort(date: Date, lang: Lang): string {
	return date.toLocaleDateString(locale(lang), { month: 'short', day: 'numeric' });
}

/**
 * Long date — "April 6, 2026" (en) / "6 เมษายน 2569" (th). For tooltips.
 * Uses the locale's native calendar (Gregorian for en, Buddhist for th).
 */
export function formatDateLong(date: Date, lang: Lang): string {
	return date.toLocaleDateString(locale(lang), {
		month: 'long',
		day: 'numeric',
		year: 'numeric'
	});
}

/**
 * Short+year date — "Apr 6, 2026" (en) / "6 เม.ย. 2569" (th).
 */
export function formatDateMedium(date: Date, lang: Lang): string {
	return date.toLocaleDateString(locale(lang), {
		month: 'short',
		day: 'numeric',
		year: 'numeric'
	});
}

/** Plain number with locale grouping. */
export function formatNumber(n: number, lang: Lang, opts: Intl.NumberFormatOptions = {}): string {
	return n.toLocaleString(locale(lang), opts);
}

/** Percentage — pass a fraction (0.12 → "+12.00%" / "-3.40%"). */
export function formatPercent(fraction: number | null, lang: Lang, digits = 2): string {
	if (fraction === null) return '—';
	const sign = fraction >= 0 ? '+' : '';
	return `${sign}${(fraction * 100).toFixed(digits)}%`;
}
