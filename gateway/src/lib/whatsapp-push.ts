/**
 * Worker-compatible WhatsApp Cloud API (Meta) push — mirrors line-push.ts.
 *
 * Alert pushes use the approved `valpha_price_alert` UTILITY template: business-
 * initiated messages REQUIRE a pre-approved template outside the 24h
 * customer-service reply window, so no free-form text is ever sent here.
 * The user's phone is linked via "flow B" (phone + 6-digit code confirmed
 * in Settings — no webhook on this side; outbound only).
 *
 * No `node:crypto` — plain fetch is Worker-safe.
 *
 * Live templates (WABA 988886257577953, language en_US):
 *   valpha_price_alert (UTILITY):
 *     HEADER (static text): ValphaSignet Alert
 *     BODY:  Your {{1}} price alert has been triggered: {{2}}.
 *            The current price is {{3}}, a change of {{4}} today.
 *            Market update: {{5}}
 *            Open the app for the full chart and details.
 *            → symbol / condition / priceLabel / changeLabel / insight
 *     FOOTER: ValphaSignet Alerts
 *     BUTTON (url, static): Open ValphaSignet → https://www.valphasignet.xyz
 *   valpha_otp (AUTHENTICATION): standard Meta OTP body ({{1}} = code) +
 *     COPY_CODE button — used by the BFF linking flow, not this module.
 *
 * Meta API gotchas baked into this shape (2026-10, don't "simplify" back):
 *   - No bare-variable HEADER (rejected: Leading/Trailing Params).
 *   - No param-only line, no trailing-param sentence end (INVALID_FORMAT).
 *   - URL button must be STATIC (trailing {{var}} URL rejected via API).
 *   - AUTHENTICATION templates use Meta's fixed body + OTP button, and the
 *     template NAME is locked to its first category forever (verification_code
 *     is stuck UTILITY-rejected → the OTP template is named valpha_otp).
 */
import type { Env } from '../env';

const GRAPH_URL = 'https://graph.facebook.com/v25.0';

/** Approved template names (must match WhatsApp Manager exactly). */
const PRICE_ALERT_TEMPLATE = 'valpha_price_alert';
const TEMPLATE_LANG = 'en_US';

/** Data needed to fill the `valpha_price_alert` template body. */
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

/** Mask a phone number for logs (`+66•••••5891`) — PII never appears raw. */
export function maskPhone(phone: string): string {
	const digits = phone.replace(/\D/g, '');
	if (digits.length < 6) return '•••';
	return `+${digits.slice(0, 2)}•••••${digits.slice(-4)}`;
}

/** Send a `price_alert` template push to one verified phone. Returns true on success. */
export async function sendWhatsAppAlert(env: Env, phone: string, data: WhatsAppAlertData): Promise<boolean> {
	if (!env.WHATSAPP_ACCESS_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
		console.warn('[whatsapp] WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID not set');
		return false;
	}

	const body = {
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

	try {
		const res = await fetch(`${GRAPH_URL}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`,
				'Content-Type': 'application/json'
			},
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) {
			// Template param mismatches land here (100/132000) — log the API
			// text, never the phone (masked).
			console.error(
				`[whatsapp] push failed → ${res.status} (to ${maskPhone(phone)}):`,
				await res.text().catch(() => '')
			);
			return false;
		}
		return true;
	} catch (e) {
		console.error(`[whatsapp] push threw (to ${maskPhone(phone)}):`, e);
		return false;
	}
}

// ─── WhatsApp push ledger (migration 029) ─────────────────────────
// Mirrors the LINE twins in email-push.ts: counts today's pushes per
// (user, rule) against TIER_LIMITS.whatsappAlertsPerDay (free 1 /
// premium 5 / investor 10). Fail-closed — a broken ledger must never
// oversend paid template messages.

export async function whatsappCountToday(env: Env, userId: string, ruleId: string | null): Promise<number> {
	const todayStart = new Date().toISOString().split('T')[0];
	const query = ruleId
		? `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=eq.${encodeURIComponent(ruleId)}&sent_at=gte.${todayStart}`
		: `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=is.null&sent_at=gte.${todayStart}`;
	try {
		const res = await fetch(`${env.SUPABASE_URL}/rest/v1/whatsapp_logs${query}`, {
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`
			},
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) {
			console.error(`[whatsapp-ledger] daily-count check failed → ${res.status} (fail-closed)`);
			return Number.POSITIVE_INFINITY;
		}
		const rows = (await res.json()) as unknown[];
		return Array.isArray(rows) ? rows.length : Number.POSITIVE_INFINITY;
	} catch (e) {
		console.error('[whatsapp-ledger] daily-count check threw (fail-closed):', e instanceof Error ? e.message : e);
		return Number.POSITIVE_INFINITY;
	}
}

export async function logWhatsappSent(env: Env, userId: string, ruleId: string, symbol: string): Promise<void> {
	try {
		await fetch(`${env.SUPABASE_URL}/rest/v1/whatsapp_logs`, {
			method: 'POST',
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
				'Content-Type': 'application/json',
				Prefer: 'return=minimal'
			},
			body: JSON.stringify({ user_id: userId, alert_rule_id: ruleId, symbol }),
			signal: AbortSignal.timeout(8_000)
		});
	} catch (e) {
		console.error('[whatsapp-ledger] logWhatsappSent failed:', e);
	}
}
