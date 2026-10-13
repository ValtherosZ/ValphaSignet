/**
 * Worker-side email delivery via Resend REST API + Clerk email lookup.
 *
 * The Worker can't use the `resend` npm package (Node-only), so this module
 * calls Resend's REST API directly with `fetch()`. User email addresses are
 * resolved via the shared `lib/clerk-api` client (single timeout + cache +
 * negative cache policy for the whole Worker).
 *
 * Once-per-day dedup is enforced via the `email_logs` table in Supabase.
 */
import type { Env } from '../env';
import { clerkUserEmail } from './clerk-api';

const RESEND_URL = 'https://api.resend.com/emails';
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

// ─── Clerk email lookup (shared lib/clerk-api cache) ─────────

export async function getUserEmail(env: Env, userId: string): Promise<string | null> {
	try {
		return await clerkUserEmail(env, userId);
	} catch (e) {
		// Mask the id in logs (PDPA log hygiene — docs/PDPA/data-inventory.md).
		console.error(`[email-push] Clerk lookup failed for ${userId.slice(0, 10)}…:`, e);
		return null;
	}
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
		if (!res.ok) {
			// FAIL-CLOSED (treat as "already emailed today"): a Supabase blip
			// returning "not emailed" made a trigger burst re-send to every
			// affected user (duplicate alerts + Resend free-tier exhaustion).
			// A sustained outage now suppresses email instead — strictly
			// better. In-app + LINE notifications are unaffected.
			console.error(`[email-push] dedup check failed → ${res.status} (fail-closed)`);
			return true;
		}
		const rows = (await res.json()) as unknown[];
		return rows.length > 0;
	} catch (e) {
		console.error('[email-push] dedup check threw (fail-closed):', e instanceof Error ? e.message : e);
		return true;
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
	/** Human-readable trigger condition, e.g. "> $1" or "crossed above $200". */
	condition?: string;
	/** Crypto assets move 24/7 — switches the change window wording. */
	isCrypto?: boolean;
	/** Day OHLC — when present, the email embeds the day-shape sparkline. */
	dayLow?: number;
	dayHigh?: number;
	openPrice?: number;
	previousClose?: number;
}

/** Day-shape sparkline (same 5-point shape as the LINE bubble hero). */
function buildSparklineUrl(
	ohlc: { dayLow: number; dayHigh: number; openPrice: number; previousClose: number },
	currentPrice: number,
	isUp: boolean
): string {
	const accentColor = isUp ? '#22c55e' : '#f97316';
	const fillColor = isUp ? 'rgba(34,197,94,0.12)' : 'rgba(249,115,22,0.12)';
	const sparkData = isUp
		? [ohlc.previousClose, ohlc.openPrice, ohlc.dayLow, ohlc.dayHigh, currentPrice]
		: [ohlc.previousClose, ohlc.openPrice, ohlc.dayHigh, ohlc.dayLow, currentPrice];
	const chartConfig = {
		type: 'line',
		data: {
			labels: ['', '', '', '', ''],
			datasets: [{
				data: sparkData,
				borderColor: accentColor,
				borderWidth: 2,
				fill: true,
				backgroundColor: fillColor,
				pointRadius: 0,
				tension: 0.4
			}]
		},
		options: {
			legend: { display: false },
			scales: {
				xAxes: [{ display: false }],
				yAxes: [{ display: false }]
			},
			layout: { padding: 5 }
		}
	};
	return `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartConfig))}&w=440&h=110&bkg=white`;
}

/** Derive the subject from live data; falls back to the caller's title. */
function alertSubject(a: AlertEmailData): string {
	if (a.changePercent == null) return a.title;
	const arrow = a.changePercent >= 0 ? '▲' : '▼';
	const absPct = Math.abs(a.changePercent).toFixed(2);
	return `VALPHASIGNET · ${a.symbol} ${arrow} ${absPct}% — Price Alert`;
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
				subject: alertSubject(data),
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

// ─── HTML Templates ───────────────────────────────────────────

function fmtPrice(n: number): string {
	return `$${n.toFixed(2)}`;
}

function fmtPercent(n: number): string {
	return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`
}

/** Bangkok-time detection stamp (matches the LINE bubble's "Detected … ICT"). */
function detectedAtIct(): string {
	return `${new Date().toLocaleTimeString('en-GB', {
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
		timeZone: 'Asia/Bangkok'
	})} ICT`;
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
	const url = `${SITE_URL}${a.actionPath}`;
	const isUp = (a.changePercent ?? 0) >= 0;
	const arrow = isUp ? '▲' : '▼';
	const changeColor = isUp ? '#16a34a' : '#ea580c';
	const changeBg = isUp ? '#dcfce7' : '#ffedd5';
	const subtitle = [a.companyName, a.sector].filter(Boolean).join(' · ');
	const absPct = a.changePercent != null ? Math.abs(a.changePercent).toFixed(2) : null;
	const moveLine = absPct
		? `${isUp ? 'up' : 'down'} ${absPct}% ${a.isCrypto ? 'in the last 24 hours' : 'today'}`
		: null;
	const trendLabel = a.isCrypto ? 'Price Trend · 24H' : 'Price Trend · Today';
	const trendText =
		(a.changePercent ?? 0) > 0 ? 'Bullish' : (a.changePercent ?? 0) < 0 ? 'Bearish' : 'Neutral';
	const sparkline =
		a.price != null && a.dayLow != null && a.dayHigh != null && a.openPrice != null && a.previousClose != null
			? buildSparklineUrl(
					{ dayLow: a.dayLow, dayHigh: a.dayHigh, openPrice: a.openPrice, previousClose: a.previousClose },
					a.price,
					isUp
				)
			: null;

	return `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#0f172a;border-radius:16px;overflow:hidden">
	${renderHeader()}
	<div style="background:#0d9488;padding:20px 24px">
		<span style="display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:#99f6e4;margin-bottom:6px">VALPHASIGNET · MARKET ALERT</span>
		<table style="width:100%;border-collapse:collapse"><tr>
			<td style="vertical-align:middle">
				<span style="display:block;font-size:24px;font-weight:800;color:#fff">${a.symbol}</span>
				${subtitle ? `<span style="display:block;font-size:12px;color:#ccfbf1;margin-top:2px">${subtitle}</span>` : ''}
			</td>
			<td style="vertical-align:middle;text-align:right">
				<span style="display:inline-block;background:${changeBg};color:${changeColor};font-size:14px;font-weight:700;padding:5px 12px;border-radius:999px">${arrow}${absPct ?? ''}${absPct ? '%' : ''}</span>
			</td>
		</tr></table>
	</div>
	${sparkline ? `<div style="background:#fff;line-height:0"><img src="${sparkline}" alt="${a.symbol} day chart" width="440" height="110" style="width:100%;max-width:440px;height:auto;display:block;border:0"></div>` : ''}
	<div style="padding:24px">
		${a.price != null ? `<span style="display:block;font-size:28px;font-weight:800;color:#fff;margin-bottom:2px">${fmtPrice(a.price)}</span>` : ''}
		${moveLine ? `<span style="display:block;font-size:13px;color:#94a3b8;margin-bottom:18px">${moveLine}</span>` : ''}
		<div style="border-top:1px solid #1e293b;padding-top:16px;margin-bottom:16px">
			<span style="display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:#0d9488;text-transform:uppercase;margin-bottom:6px">Price Alert</span>
			<span style="display:block;font-size:14px;color:#cbd5e1;line-height:1.5;margin-bottom:2px">Price approaching the level you're watching</span>
			${a.condition ? `<span style="display:block;font-size:12px;color:#94a3b8;margin-top:2px">Target: ${a.condition} · Detected ${detectedAtIct()}</span>` : ''}
		</div>
		<table style="width:100%;border-collapse:collapse;border-top:1px solid #1e293b;margin-bottom:20px"><tr>
			<td style="padding-top:14px;font-size:12px;color:#94a3b8">${trendLabel}</td>
			<td style="padding-top:14px;text-align:right;font-size:14px;font-weight:700;color:${changeColor}">${trendText}</td>
		</tr></table>
		<a href="${url}" style="display:block;text-align:center;background:#0d9488;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">Open ${a.symbol} Chart →</a>
	</div>
	<div style="padding:14px 24px;background:#0b1120;text-align:center">
		<a href="${SITE_URL}/settings" style="font-size:11px;color:#64748b;text-decoration:none">ValphaSignet · Manage alert preferences</a>
	</div>
</div>`;
}

function renderAlertText(a: AlertEmailData): string {
	const priceLine =
		a.price != null
			? `\n${fmtPrice(a.price)}${a.changePercent != null ? ` (${fmtPercent(a.changePercent)} ${a.isCrypto ? 'in the last 24 hours' : 'today'})` : ''}`
			: '';
	const targetLine = a.condition ? `\nTarget: ${a.condition} · Detected ${detectedAtIct()}` : '';
	return `${a.title}\n${a.symbol}${priceLine}${targetLine}\n\n${a.message}\n\n${SITE_URL}${a.actionPath}`;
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
