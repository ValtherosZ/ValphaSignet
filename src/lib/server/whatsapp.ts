/**
 * WhatsApp Cloud API (Meta) server helpers (SvelteKit side).
 *
 * All logic lives in `./whatsapp-core.ts` (pure, testable); this module only
 * binds it to the runtime env via `$env/dynamic/private` (mirrors line.ts):
 *   - isWhatsappConfigured()                 — credentials present
 *   - sendVerificationCode(phone, code)      — Settings linking (flow B)
 *   - sendPriceAlert(phone, data)            — fundamentals cron pipeline
 */
import { env } from '$env/dynamic/private';
import {
	postTemplate,
	buildPriceAlertPayload,
	buildVerificationCodePayload,
	maskPhone,
	type WhatsAppResult,
	type WhatsAppAlertData
} from './whatsapp-core';

export type { WhatsAppResult, WhatsAppAlertData };
export { normalizePhone, maskPhone } from './whatsapp-core';

/** Read env vars lazily — serverless functions may not have them at module load. */
function getAccessToken(): string {
	return env.WHATSAPP_ACCESS_TOKEN || '';
}

function getPhoneNumberId(): string {
	return env.WHATSAPP_PHONE_NUMBER_ID || '';
}

export function isWhatsappConfigured(): boolean {
	return !!getAccessToken() && !!getPhoneNumberId();
}

/** Send the 6-digit linking code (Settings → flow B). */
export function sendVerificationCode(phone: string, code: string): Promise<WhatsAppResult> {
	return postTemplate(
		getAccessToken(),
		getPhoneNumberId(),
		buildVerificationCodePayload(phone, code),
		'verification code',
		maskPhone(phone)
	);
}

/** Send a price-alert template push (used by the fundamentals cron). */
export function sendPriceAlert(phone: string, data: WhatsAppAlertData): Promise<WhatsAppResult> {
	return postTemplate(
		getAccessToken(),
		getPhoneNumberId(),
		buildPriceAlertPayload(phone, data),
		'price alert',
		maskPhone(phone)
	);
}
