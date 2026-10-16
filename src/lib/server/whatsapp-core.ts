/**
 * Pure WhatsApp Cloud API (Meta) core — no `$env`/SvelteKit imports so it
 * stays unit-testable (mirrors line-core.ts). The env-bound wrapper lives in
 * ./whatsapp.ts.
 *
 * Business-initiated messages REQUIRE an approved template outside the 24h
 * customer-service reply window, so everything here is template-based.
 * Live templates (WABA 988886257577953, language en_US):
 *
 *   valpha_price_alert (UTILITY):
 *     HEADER (static text): ValphaSignet Alert
 *     BODY:  Your {{1}} price alert has been triggered: {{2}}.
 *            The current price is {{3}}, a change of {{4}} today.
 *            Market update: {{5}}
 *            Open the app for the full chart and details.
 *            → symbol / condition / priceLabel / changeLabel / insight
 *     FOOTER: ValphaSignet Alerts
 *     BUTTON (url, static): Open ValphaSignet → https://www.valphasignet.xyz
 *
 *   valpha_otp (AUTHENTICATION): Meta's standard OTP body ({{1}} = code,
 *     security recommendation on) + COPY_CODE button.
 *
 * Meta template gotchas baked into these names/shapes (2026-10):
 *   - A template NAME is locked to its first category forever (the original
 *     `verification_code` name is stuck UTILITY-rejected → renamed valpha_otp).
 *   - No bare-variable HEADER, no param-only line, no trailing-param body
 *     end (INVALID_FORMAT / Leading-Trailing Params).
 *   - URL buttons must be STATIC via the API (trailing {{var}} URLs rejected).
 */

export const PRICE_ALERT_TEMPLATE = 'valpha_price_alert';
export const VERIFICATION_CODE_TEMPLATE = 'valpha_otp';
export const TEMPLATE_LANG = 'en_US';

export interface WhatsAppAlertData {
	/** Ticker, e.g. `AAPL` (body param 1). */
	symbol: string;
	/** Human trigger description, e.g. `crossed above $200` (body param 2). */
	condition: string;
	/** Display price, e.g. `$210.96` (body param 3). */
	priceLabel: string;
	/** Signed change percent, e.g. `+4.03%` (body param 4). */
	changeLabel: string;
	/** AI insight or template sentence (body param 5). */
	insight: string;
}

/** Structured result — callers log failures without throwing (LineResult parity). */
export interface WhatsAppResult {
	ok: boolean;
	status: number;
	error?: string;
}

/**
 * Normalize user input to E.164. Accepts:
 *   - `+66xxxxxxx`, `+1 (555) 672-0857`, `0066…` (→ +66…)
 *   - Thai local `0812345678` → `+66812345678`
 * Returns null when the result isn't a plausible phone (7–15 digits).
 */
export function normalizePhone(input: string): string | null {
	const trimmed = input.trim().replace(/[\s\-().]/g, '');
	let digits = trimmed;
	if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
	if (digits.startsWith('0') && !digits.startsWith('00')) {
		// Local Thai format → country code 66 (primary market of the app).
		digits = `+66${digits.slice(1)}`;
	}
	if (!digits.startsWith('+')) return null;
	const body = digits.slice(1);
	if (!/^\d{7,15}$/.test(body)) return null;
	return `+${body}`;
}

/** Mask a phone for logs (`+66•••••5891`) — PII never appears raw. */
export function maskPhone(phone: string): string {
	const digits = phone.replace(/\D/g, '');
	if (digits.length < 6) return '•••';
	return `+${digits.slice(0, 2)}•••••${digits.slice(-4)}`;
}

/** POST /{phone-number-id}/messages payload for the `valpha_price_alert` template. */
export function buildPriceAlertPayload(phone: string, data: WhatsAppAlertData) {
	return {
		messaging_product: 'whatsapp',
		recipient_type: 'individual',
		to: phone,
		type: 'template',
		template: {
			name: PRICE_ALERT_TEMPLATE,
			language: { code: TEMPLATE_LANG },
			components: [
				{
					type: 'body',
					parameters: [
						{ type: 'text', text: data.symbol },
						{ type: 'text', text: data.condition },
						{ type: 'text', text: data.priceLabel },
						{ type: 'text', text: data.changeLabel },
						{ type: 'text', text: data.insight }
					]
				}
			]
		}
	};
}

/** POST /{phone-number-id}/messages payload for `valpha_otp` (AUTHENTICATION). */
export function buildVerificationCodePayload(phone: string, code: string) {
	return {
		messaging_product: 'whatsapp',
		recipient_type: 'individual',
		to: phone,
		type: 'template',
		template: {
			name: VERIFICATION_CODE_TEMPLATE,
			language: { code: TEMPLATE_LANG },
			components: [
				{ type: 'body', parameters: [{ type: 'text', text: code }] }
			]
		}
	};
}

/** Shared POST to the Cloud API with structured results. */
export async function postTemplate(
	accessToken: string,
	phoneNumberId: string,
	payload: unknown,
	failureLabel: string,
	phoneForLog: string
): Promise<WhatsAppResult> {
	if (!accessToken || !phoneNumberId) {
		console.error(`[whatsapp] ${failureLabel} failed: WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID not configured`);
		return { ok: false, status: 0, error: 'not_configured' };
	}
	try {
		const res = await fetch(`https://graph.facebook.com/v25.0/${phoneNumberId}/messages`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${accessToken}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) {
			console.error(`[whatsapp] ${failureLabel} failed → ${res.status} (to ${phoneForLog})`);
			return { ok: false, status: res.status, error: await res.text().catch(() => '') };
		}
		return { ok: true, status: res.status };
	} catch (e) {
		console.error(`[whatsapp] ${failureLabel} threw (to ${phoneForLog}):`, e instanceof Error ? e.message : e);
		return { ok: false, status: 0, error: 'network' };
	}
}
