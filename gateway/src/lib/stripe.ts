/**
 * Thin Stripe REST client for the Worker (no SDK — it pulls Node polyfills).
 *
 * Only the three endpoints the gateway needs:
 *   - POST /v1/checkout/sessions      (subscription checkout)
 *   - POST /v1/billing_portal/sessions (manage/cancel billing)
 *   - GET  /v1/subscriptions/:id      (webhook re-sync)
 *
 * Stripe accepts `application/x-www-form-urlencoded` bodies; nested params
 * use bracket keys (`line_items[0][price]`) which URLSearchParams carries
 * verbatim.
 */
import type { Env } from '../env';
import { priceIdToTier as sharedPriceIdToTier } from '../../../packages/shared/src/tiers';

const STRIPE_API = 'https://api.stripe.com/v1';
const TIMEOUT_MS = 10_000;

/** Raw Stripe error payload (partial). */
export class StripeError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

async function stripeRequest<T>(
	env: Env,
	method: string,
	path: string,
	params?: URLSearchParams
): Promise<T> {
	if (!env.STRIPE_SECRET_KEY) throw new StripeError(503, 'Stripe not configured');
	let res: Response;
	try {
		res = await fetch(`${STRIPE_API}${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
				'Content-Type': 'application/x-www-form-urlencoded'
			},
			body: params ? params.toString() : undefined,
			signal: AbortSignal.timeout(TIMEOUT_MS)
		});
	} catch (e) {
		throw new StripeError(502, `Stripe request failed: ${(e as Error).message}`);
	}
	const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
	if (!res.ok) {
		const err = json.error as { message?: string } | undefined;
		throw new StripeError(res.status, err?.message || `Stripe ${res.status}`);
	}
	return json as T;
}

// ─── Checkout sessions ─────────────────────────────────────────

export interface CheckoutSessionInput {
	priceId: string;
	userId: string;
	customerEmail?: string;
	successUrl: string;
	cancelUrl: string;
}

/** Create a subscription Checkout Session; returns `{ id, url }`. */
export function createCheckoutSession(env: Env, input: CheckoutSessionInput): Promise<{ id: string; url: string }> {
	const p = new URLSearchParams();
	p.set('mode', 'subscription');
	p.set('line_items[0][price]', input.priceId);
	p.set('line_items[0][quantity]', '1');
	p.set('client_reference_id', input.userId);
	p.set('subscription_data[metadata][userId]', input.userId);
	if (input.customerEmail) p.set('customer_email', input.customerEmail);
	p.set('success_url', input.successUrl);
	p.set('cancel_url', input.cancelUrl);
	return stripeRequest(env, 'POST', '/checkout/sessions', p);
}

/** Create a billing-portal session (manage payment / cancel); returns `{ url }`. */
export function createPortalSession(env: Env, customerId: string, returnUrl: string): Promise<{ url: string }> {
	const p = new URLSearchParams();
	p.set('customer', customerId);
	p.set('return_url', returnUrl);
	return stripeRequest(env, 'POST', '/billing_portal/sessions', p);
}

// ─── Subscriptions (webhook re-sync) ───────────────────────────

/** Minimal subscription shape the webhook handler needs. */
export interface StripeSubscription {
	id: string;
	status: string;
	customer: string | { id: string };
	metadata: Record<string, string>;
	items: { data: { price: { id: string } }[] };
}

export function retrieveSubscription(env: Env, subId: string): Promise<StripeSubscription> {
	return stripeRequest(env, 'GET', `/subscriptions/${encodeURIComponent(subId)}`);
}

// ─── Tier mapping ──────────────────────────────────────────────

/** Map a Stripe price id → tier via the price-ID vars (shared mapping). */
export function priceIdToTier(env: Env, priceId: string): 'premium' | 'investor' | null {
	const tier = sharedPriceIdToTier(
		{
			premiumMonthly: env.STRIPE_PRICE_PREMIUM_MONTHLY,
			premiumYearly: env.STRIPE_PRICE_PREMIUM_YEARLY,
			investorMonthly: env.STRIPE_PRICE_INVESTOR_MONTHLY,
			investorYearly: env.STRIPE_PRICE_INVESTOR_YEARLY
		},
		priceId
	);
	return tier === 'premium' || tier === 'investor' ? tier : null;
}

// ─── Webhook signature (Web Crypto) ────────────────────────────

/**
 * Verify a `stripe-signature` header against the raw body.
 * Format: `t=<unix>,v1=<hex>[,v1=<hex>…]` — the signed payload is
 * `<t>.<rawBody>`, HMAC-SHA256 with STRIPE_WEBHOOK_SECRET. Rejects stale
 * timestamps (5-min tolerance, Stripe's recommended window).
 */
export async function verifyStripeSignature(
	secret: string,
	header: string,
	rawBody: string
): Promise<boolean> {
	let timestamp = '';
	const v1s: string[] = [];
	for (const part of header.split(',')) {
		const idx = part.indexOf('=');
		if (idx < 0) continue;
		const k = part.slice(0, idx).trim();
		const v = part.slice(idx + 1).trim();
		if (k === 't') timestamp = v;
		else if (k === 'v1') v1s.push(v);
	}
	if (!timestamp || v1s.length === 0) return false;

	const ts = Number(timestamp);
	if (!Number.isFinite(ts)) return false;
	const skew = Math.abs(Date.now() / 1000 - ts);
	if (skew > 300) return false;

	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign']
	);
	const mac = await crypto.subtle.sign(
		'HMAC',
		key,
		new TextEncoder().encode(`${timestamp}.${rawBody}`)
	);
	const expected = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');

	for (const candidate of v1s) {
		if (timingSafeEqualHex(candidate, expected)) return true;
	}
	return false;
}

/** Constant-time hex comparison (mirrors app-token.ts). */
function timingSafeEqualHex(a: string, b: string): boolean {
	const max = Math.max(a.length, b.length);
	let diff = a.length ^ b.length;
	for (let i = 0; i < max; i++) {
		diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
	}
	return diff === 0;
}
