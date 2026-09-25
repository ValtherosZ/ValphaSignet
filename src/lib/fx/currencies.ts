/**
 * Curated display-currency list. All codes are ECB/Frankfurter-supported
 * (daily reference rates). Kept in a plain module so both the client UI and
 * the BFF settings route validate against the same source.
 */
export interface DisplayCurrency {
	code: string;
	label: string;
}

export const DISPLAY_CURRENCIES: readonly DisplayCurrency[] = [
	{ code: 'USD', label: 'US Dollar ($)' },
	{ code: 'THB', label: 'Thai Baht (฿)' },
	{ code: 'EUR', label: 'Euro (€)' },
	{ code: 'GBP', label: 'British Pound (£)' },
	{ code: 'JPY', label: 'Japanese Yen (¥)' },
	{ code: 'SGD', label: 'Singapore Dollar (S$)' },
	{ code: 'AUD', label: 'Australian Dollar (A$)' },
	{ code: 'CNY', label: 'Chinese Yuan (¥)' },
	{ code: 'HKD', label: 'Hong Kong Dollar (HK$)' }
] as const;

export const DISPLAY_CURRENCY_CODES: readonly string[] = DISPLAY_CURRENCIES.map((c) => c.code);

/** True when `code` is in the curated display list. */
export function isDisplayCurrency(code: string): boolean {
	return DISPLAY_CURRENCY_CODES.includes(code.toUpperCase());
}
