/**
 * Worker-side email delivery via Resend REST API + Clerk email lookup.
 *
 * The Worker can't use the `resend` npm package (Node-only), so this module
 * calls Resend's REST API directly with `fetch()`. User email addresses are
 * resolved from Clerk's Backend API (also pure `fetch`), cached per-run.
 *
 * Once-per-day dedup is enforced via the `email_logs` table in Supabase.
 */
import type { Env } from '../env';

const RESEND_URL = 'https://api.resend.com/emails';
const CLERK_API = 'https://api.clerk.com/v1/users';
/**
 * Sender identity must match a domain verified in Resend. `noreply@valphasignet.xyz`
 * is rejected while that domain is unverified (Resend 403 — and the fallback
 * `onboarding@resend.dev` only delivers to the Resend account owner), so it's
 * read from env — the same source the Vercel BFF uses (`src/lib/email.ts`).
 */
const DEFAULT_FROM = 'ValphaSignet Alerts <onboarding@resend.dev>';
const emailFrom = (env: Env): string => env.ALERT_EMAIL_FROM || DEFAULT_FROM;
const SITE_URL = 'https://www.valphasignet.xyz';
const TIMEOUT_MS = 10_000;

// ─── Clerk email lookup (cached per run) ─────────────────────

const emailCache = new Map<string, string | null>();

export async function getUserEmail(env: Env, userId: string): Promise<string | null> {
	if (emailCache.has(userId)) return emailCache.get(userId)!;
	let email: string | null = null;
	try {
		const res = await fetch(`${CLERK_API}/${userId}`, {
			headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (res.ok) {
			const user = (await res.json()) as {
				primary_email_address_id?: string;
				email_addresses?: { id: string; email_address: string }[];
			};
			const primary =
				user.email_addresses?.find((e) => e.id === user.primary_email_address_id) ||
				user.email_addresses?.[0];
			email = primary?.email_address ?? null;
		}
	} catch (e) {
		// Mask the id in logs (PDPA log hygiene — docs/PDPA/data-inventory.md).
		console.error(`[email-push] Clerk lookup failed for ${userId.slice(0, 10)}…:`, e);
	}
	emailCache.set(userId, email);
	return email;
}

// ─── Once-per-day dedup ──────────────────────────────────────

export async function wasEmailedToday(
	env: Env,
	userId: string,
	ruleId: string | null
): Promise<boolean> {
	const todayStart = new Date().toISOString().split('T')[0];
	const query = ruleId
		? `?user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=eq.${encodeURIComponent(ruleId)}&sent_at=gte.${todayStart}&limit=1`
		: `?user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=is.null&sent_at=gte.${todayStart}&limit=1`;
	try {
		const res = await fetch(
			`${env.SUPABASE_URL}/rest/v1/email_logs${query}`,
			{
				headers: {
					apikey: env.SUPABASE_SERVICE_KEY,
					Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
				},
				signal: AbortSignal.timeout(8_000),
			}
		);
		if (!res.ok) return false;
		const rows = (await res.json()) as unknown[];
		return rows.length > 0;
	} catch {
		return false;
	}
}

export async function logEmailSent(
	env: Env,
	userId: string,
	ruleId: string | null,
	symbol: string,
	price: number | null
): Promise<void> {
	try {
		await fetch(`${env.SUPABASE_URL}/rest/v1/email_logs`, {
			method: 'POST',
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
				'Content-Type': 'application/json',
				Prefer: 'return=minimal',
			},
			body: JSON.stringify({
				user_id: userId,
				alert_rule_id: ruleId,
				symbol,
				triggered_price: price,
				status: 'sent',
				error: null,
			}),
			signal: AbortSignal.timeout(8_000),
		});
	} catch (e) {
		console.error('[email-push] logEmailSent failed:', e);
	}
}

// ─── Resend send ─────────────────────────────────────────────

export interface AlertEmailData {
	to: string;
	symbol: string;
	title: string;
	message: string;
	severity: string;
	actionPath: string;
	companyName?: string;
	sector?: string;
	price?: number;
	changePercent?: number;
	insight?: string;
}

export async function sendAlertEmail(env: Env, data: AlertEmailData): Promise<boolean> {
	if (!env.RESEND_API_KEY) return false;
	const html = renderAlertHtml(data);
	const text = renderAlertText(data);
	try {
		const res = await fetch(RESEND_URL, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.RESEND_API_KEY}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				from: emailFrom(env),
				to: data.to,
				subject: data.title,
				html,
				text,
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!res.ok) {
			console.error(`[email-push] Resend alert failed: ${res.status} ${await res.text()}`);
			return false;
		}
		return true;
	} catch (e) {
		console.error('[email-push] Resend alert threw:', e);
		return false;
	}
}

export interface EconomicEmailData {
	to: string;
	title: string;
	currency: string;
	impact: string;
	date: string;
	forecast: string;
	previous: string;
	aiInsight?: string | null;
}

export async function sendEconomicEmail(env: Env, data: EconomicEmailData): Promise<boolean> {
	if (!env.RESEND_API_KEY) return false;
	const html = renderEconomicHtml(data);
	const text = renderEconomicText(data);
	try {
		const res = await fetch(RESEND_URL, {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${env.RESEND_API_KEY}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				from: emailFrom(env),
				to: data.to,
				subject: `${data.impact} Impact: ${data.currency} ${data.title}`,
				html,
				text,
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!res.ok) {
			console.error(`[email-push] Resend economic failed: ${res.status} ${await res.text()}`);
			return false;
		}
		return true;
	} catch (e) {
		console.error('[email-push] Resend economic threw:', e);
		return false;
	}
}

// ─── HTML Templates (ported from src/lib/email.ts) ───────────

const SEVERITY_COLORS: Record<string, string> = {
	info: '#10b981',
	warning: '#f59e0b',
	critical: '#94a3b8',
	danger: '#94a3b8',
};

function fmtPrice(n: number): string {
	return `$${n.toFixed(2)}`;
}

function fmtPercent(n: number): string {
	return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`
}

/** Brand header: square logo + wordmark, matching the web app navbar/sidebar. */
function renderHeader(wordmarkColor: string = '#fff'): string {
	return `<div style="padding:20px 24px;border-bottom:1px solid #1e293b">
		<table cellpadding="0" cellspacing="0"><tr>
			<td><img src="${SITE_URL}/logo-square.png" alt="" width="36" height="36" style="width:36px;height:36px;border-radius:9px;object-fit:cover;display:block"></td>
			<td style="padding-left:10px"><span style="font-size:17px;font-weight:700;color:${wordmarkColor};vertical-align:middle">ValphaSignet</span></td>
		</tr></table>
	</div>`
}

function renderAlertHtml(a: AlertEmailData): string {
	const color = SEVERITY_COLORS[a.severity] ?? SEVERITY_COLORS.info;
	const url = `${SITE_URL}${a.actionPath}`;
	const subtitle = [a.companyName, a.sector].filter(Boolean).join(' · ');
	const priceBlock =
		a.price != null
			? `<div style="text-align:right">
				<span style="display:block;font-size:24px;font-weight:800;color:#fff">${fmtPrice(a.price)}</span>
				${a.changePercent != null ? `<span style="display:block;font-size:14px;font-weight:600;color:${a.changePercent >= 0 ? '#34d399' : '#f87171'}">${a.changePercent >= 0 ? '▲' : '▼'} ${fmtPercent(a.changePercent)} today</span>` : ''}
			</div>`
			: '';
	const insightBlock = a.insight
		? `<div style="background:#1e293b;border-radius:8px;padding:12px 16px;margin:16px 0">
			<p style="font-size:13px;color:#94a3b8;margin:0 0 4px;font-weight:600">AI Insight</p>
			<p style="font-size:13px;color:#cbd5e1;margin:0;line-height:1.6">${a.insight}</p>
		</div>`
		: '';

	return `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#0f172a;border-radius:16px;overflow:hidden">
	<div style="padding:20px 24px;border-bottom:1px solid #1e293b">
		<span style="font-size:17px;font-weight:700;color:#fff">ValphaSignet</span>
	</div>
	${renderHeader()}
	<div style="padding:24px">
		<div style="display:inline-block;background:${color}22;color:${color};font-size:11px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;padding:4px 10px;border-radius:6px;margin-bottom:16px">${a.title}</div>
		<table style="width:100%;border-collapse:collapse"><tr>
			<td style="vertical-align:top">
				<span style="display:block;font-size:20px;font-weight:700;color:#fff">${a.symbol}</span>
				${subtitle ? `<span style="display:block;font-size:12px;color:#94a3b8;margin-top:2px">${subtitle}</span>` : ''}
			</td>
			<td style="vertical-align:top">${priceBlock}</td>
		</tr></table>
		<p style="font-size:14px;line-height:1.6;color:#cbd5e1;margin:18px 0">${a.message}</p>
		${insightBlock}
		<a href="${url}" style="display:block;text-align:center;background:#059669;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View ${a.symbol} →</a>
	</div>
	<div style="padding:14px 24px;background:#0b1120;text-align:center">
		<span style="font-size:11px;color:#64748b">ValphaSignet · You set up an alert for this stock</span>
	</div>
</div>`;
}

function renderAlertText(a: AlertEmailData): string {
	const priceLine =
		a.price != null
			? `\n${fmtPrice(a.price)}${a.changePercent != null ? ` (${fmtPercent(a.changePercent)} today)` : ''}`
			: '';
	return `${a.title}\n${a.symbol}${priceLine}\n\n${a.message}${a.insight ? `\n\nAI: ${a.insight}` : ''}\n\n${SITE_URL}${a.actionPath}`;
}

function renderEconomicHtml(e: EconomicEmailData): string {
	const impactColors: Record<string, string> = {
		High: '#dc2626',
		Medium: '#ea580c',
		Low: '#64748b',
		Holiday: '#2563eb',
	};
	const color = impactColors[e.impact] ?? '#64748b';
	const time = new Date(e.date).toLocaleTimeString('en-US', {
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
		timeZone: 'America/New_York',
	});

	return `<div style="font-family:Inter,system-ui,Arial,sans-serif;max-width:520px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
	${renderHeader('#0f172a')}
	<div style="background:${color};padding:20px 24px">
		<div style="display:flex;justify-content:space-between;align-items:center">
			<span style="color:#fff;font-size:13px;font-weight:600">${e.impact} Impact</span>
			<span style="color:#fff;font-size:13px;font-weight:700">${e.currency}</span>
		</div>
		<h2 style="color:#fff;margin:8px 0 0;font-size:18px;font-weight:700">${e.title}</h2>
	</div>
	<div style="padding:20px 24px">
		<div style="display:flex;gap:24px;margin-bottom:16px">
			<div>
				<p style="font-size:11px;color:#94a3b8;margin:0 0 2px">Time (ET)</p>
				<p style="font-size:15px;font-weight:600;margin:0">${time}</p>
			</div>
			<div>
				<p style="font-size:11px;color:#94a3b8;margin:0 0 2px">Forecast</p>
				<p style="font-size:15px;font-weight:600;margin:0">${e.forecast || '—'}</p>
			</div>
			<div>
				<p style="font-size:11px;color:#94a3b8;margin:0 0 2px">Previous</p>
				<p style="font-size:15px;color:#64748b;font-weight:600;margin:0">${e.previous || '—'}</p>
			</div>
		</div>
		${e.aiInsight ? `<div style="background:#f8fafc;border-radius:8px;padding:12px 16px;margin-bottom:16px"><p style="font-size:13px;color:#475569;margin:0;line-height:1.5">${e.aiInsight}</p></div>` : ''}
		<a href="${SITE_URL}/calendar" style="display:inline-block;background:#0d9488;color:#fff;text-decoration:none;padding:10px 24px;border-radius:8px;font-size:14px;font-weight:600">View Calendar →</a>
	</div>
	<div style="padding:12px 24px;border-top:1px solid #e2e8f0">
		<a href="${SITE_URL}/settings" style="font-size:11px;color:#94a3b8;text-decoration:none">Manage email preferences</a>
	</div>
</div>`;
}

function renderEconomicText(e: EconomicEmailData): string {
	const time = new Date(e.date).toLocaleTimeString('en-US', {
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
		timeZone: 'America/New_York',
	});
	return `${e.impact} Impact — ${e.currency}
${e.title}
Time: ${time} ET
Forecast: ${e.forecast || '—'}
Previous: ${e.previous || '—'}
${e.aiInsight ? `\n${e.aiInsight}\n` : ''}
View: ${SITE_URL}/calendar`;
}
