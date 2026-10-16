/**
 * Worker-side email delivery via Resend REST API + Clerk email lookup.
 *
 * The Worker can't use the `resend` npm package (Node-only), so this module
 * calls Resend's REST API directly with `fetch()`. User email addresses are
 * resolved via the shared `lib/clerk-api` client (single timeout + cache +
 * negative cache policy for the whole Worker).
 *
 * Daily tier-based caps are enforced via the `email_logs` table in Supabase
 * (see emailCountToday + shared TIER_LIMITS.alertEmailsPerDay).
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

// ─── Daily email count (tier-based cap) ──────────────────────

/**
 * Alert emails sent today (rolling UTC day) for this user+rule. Tier caps
 * are applied by the caller (shared TIER_LIMITS.alertEmailsPerDay: free 1,
 * premium 5, investor 10). FAIL-CLOSED (returns Infinity on error): a
 * Supabase blip returning "0 sent" made a trigger burst re-send to every
 * affected user (duplicate alerts + Resend free-tier exhaustion). A
 * sustained outage now suppresses email instead — strictly better.
 * In-app + LINE notifications are unaffected.
 */
export async function emailCountToday(env: Env, userId: string, ruleId: string | null): Promise<number> {
	const todayStart = new Date().toISOString().split('T')[0];
	const query = ruleId
		? `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=eq.${encodeURIComponent(ruleId)}&sent_at=gte.${todayStart}`
		: `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=is.null&sent_at=gte.${todayStart}`;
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
			console.error(`[email-push] daily-count check failed → ${res.status} (fail-closed)`);
			return Number.POSITIVE_INFINITY;
		}
		const rows = (await res.json()) as unknown[];
		return Array.isArray(rows) ? rows.length : Number.POSITIVE_INFINITY;
	} catch (e) {
		console.error('[email-push] daily-count check threw (fail-closed):', e instanceof Error ? e.message : e);
		return Number.POSITIVE_INFINITY;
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

// ─── LINE push ledger (migration 028) ──────────────────────────────
// Mirrors the email twins for the LINE channel: counts today's pushes per
// (user, rule) against TIER_LIMITS.lineAlertsPerDay (free 1 / premium 5 /
// investor 10). Fail-closed like emailCountToday — a broken ledger must
// never oversend LINE pushes.

export async function lineCountToday(env: Env, userId: string, ruleId: string | null): Promise<number> {
	const todayStart = new Date().toISOString().split('T')[0];
	const query = ruleId
		? `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=eq.${encodeURIComponent(ruleId)}&sent_at=gte.${todayStart}`
		: `?select=id&user_id=eq.${encodeURIComponent(userId)}&alert_rule_id=is.null&sent_at=gte.${todayStart}`;
	try {
		const res = await fetch(`${env.SUPABASE_URL}/rest/v1/line_logs${query}`, {
			headers: {
				apikey: env.SUPABASE_SERVICE_KEY,
				Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`
			},
			signal: AbortSignal.timeout(8_000)
		});
		if (!res.ok) {
			console.error(`[line-ledger] daily-count check failed → ${res.status} (fail-closed)`);
			return Number.POSITIVE_INFINITY;
		}
		const rows = (await res.json()) as unknown[];
		return Array.isArray(rows) ? rows.length : Number.POSITIVE_INFINITY;
	} catch (e) {
		console.error('[line-ledger] daily-count check threw (fail-closed):', e instanceof Error ? e.message : e);
		return Number.POSITIVE_INFINITY;
	}
}

export async function logLineSent(env: Env, userId: string, ruleId: string, symbol: string): Promise<void> {
	try {
		await fetch(`${env.SUPABASE_URL}/rest/v1/line_logs`, {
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
		console.error('[line-ledger] logLineSent failed:', e);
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

/** Day-shape sparkline fallback (5-point) when the 24h series fetch fails. */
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

export interface TrendSeries {
	name: string;
	times: number[];
	closes: number[];
	high?: number;
	low?: number;
	volume?: number;
	price?: number;
	changePercent?: number;
}

/**
 * Real 24h hourly series + meta from Yahoo (no API key). Used for the
 * labeled trend chart and the 24h high/low/volume stat row. Returns null on
 * any failure — callers fall back to the OHLC sparkline.
 */
export async function fetchYahoo24h(symbol: string): Promise<TrendSeries | null> {
	try {
		const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1h&range=1d`;
		const res = await fetch(url, {
			headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ValphaSignet/1.0)' },
			signal: AbortSignal.timeout(6_000)
		});
		if (!res.ok) return null;
		const j = (await res.json()) as {
			chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ close?: (number | null)[] }> }; meta?: Record<string, unknown> }> }
		};
		const r = j.chart?.result?.[0];
		if (!r) return null;
		const rawCloses = r.indicators?.quote?.[0]?.close ?? [];
		const times: number[] = [];
		const closes: number[] = [];
		for (let i = 0; i < rawCloses.length && i < (r.timestamp?.length ?? 0); i++) {
			const v = rawCloses[i];
			if (typeof v === 'number' && Number.isFinite(v)) {
				times.push(r.timestamp![i]);
				closes.push(v);
			}
		}
		if (closes.length < 5) return null;
		const meta = r.meta ?? {};
		const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
		return {
			name: (typeof meta.shortName === 'string' && meta.shortName) || (typeof meta.longName === 'string' && meta.longName) || symbol,
			times,
			closes,
			high: num(meta.regularMarketDayHigh),
			low: num(meta.regularMarketDayLow),
			volume: num(meta.regularMarketVolume),
			price: num(meta.regularMarketPrice),
			changePercent: num(meta.regularMarketChangePercent)
		};
	} catch {
		return null;
	}
}

/** Compact USD volume/price: $42.68B / $1.2M / $980K. */
export function fmtCompactUsd(n: number): string {
	if (!Number.isFinite(n)) return '—';
	if (Math.abs(n) >= 1e12) return `$${(n / 1e12).toFixed(2)}T`;
	if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
	if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
	if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(2)}K`;
	return `$${n.toFixed(2)}`;
}

// ─── Stock logos (email-safe PNGs — SVGs don't render in Gmail/Outlook) ────

const FMP_IMAGE_BASE = 'https://financialmodelingprep.com/image-stock';

/** Resolve an email-safe PNG logo for a symbol (stocks + crypto); null if none. */
export async function resolveLogoUrl(symbol: string): Promise<string | null> {
	try {
		const url = `${FMP_IMAGE_BASE}/${encodeURIComponent(symbol.toUpperCase())}.png`;
		const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(4_000) });
		return res.ok && (res.headers.get('content-type') || '').includes('image') ? url : null;
	} catch {
		return null;
	}
}

const BADGE_COLORS = ['#0d9488', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#65a30d', '#0284c7', '#4f46e5'];

function badgeColor(seed: string): string {
	let h = 0;
	for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
	return BADGE_COLORS[h % BADGE_COLORS.length];
}

/** Colored initials badge (StockAvatar-style) — the no-logo fallback. */
function badgeHtml(symbol: string, size: number): string {
	const initials = symbol.replace(/[^A-Z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';
	const fontSize = Math.max(9, Math.round(size * 0.42));
	return `<table style="border-collapse:separate"><tr><td width="${size}" height="${size}" style="width:${size}px;height:${size}px;background:${badgeColor(symbol)};border-radius:${Math.round(size / 4)}px;text-align:center;vertical-align:middle;font-size:${fontSize}px;font-weight:700;color:#fff;font-family:Arial,sans-serif">${initials}</td></tr></table>`;
}

/** Logo table cell: PNG when available, initials badge otherwise. */
function logoCellHtml(logo: string | null | undefined, symbol: string, size: number): string {
	const img = logo
		? `<img src="${logo}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px;border-radius:${Math.round(size / 5)}px;display:block;border:0">`
		: badgeHtml(symbol, size);
	return `<td width="${size + 6}" style="width:${size + 6}px;vertical-align:middle;padding-right:8px">${img}</td>`;
}

/** Labeled 24h area chart (QuickChart) with time x-axis + comma y ticks. */
export function buildTrendChartUrl(series: TrendSeries, isUp: boolean): string {
	const accentColor = isUp ? '#16a34a' : '#ea580c';
	const fillColor = isUp ? 'rgba(22,163,74,0.10)' : 'rgba(234,88,12,0.10)';
	const step = Math.max(1, Math.ceil(series.closes.length / 7));
	const labels = series.times.map((t, i) =>
		i % step === 0
			? new Date(t * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
			: ''
	);
	const chartConfig = {
		type: 'line',
		data: {
			labels,
			datasets: [{
				data: series.closes,
				borderColor: accentColor,
				borderWidth: 2,
				fill: true,
				backgroundColor: fillColor,
				pointRadius: 0,
				tension: 0.35
			}]
		},
		options: {
			legend: { display: false },
			formatNumber: true,
			scales: {
				xAxes: [{ ticks: { fontColor: '#94a3b8', fontSize: 10, maxRotation: 0 }, gridLines: { display: false } }],
				yAxes: [{ ticks: { fontColor: '#94a3b8', fontSize: 10, maxTicksLimit: 4 }, gridLines: { color: '#e2e8f0' } }]
			},
			layout: { padding: 6 }
		}
	};
	return `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartConfig))}&w=440&h=190&bkg=white`;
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
	const [series, logo] = await Promise.all([
		fetchYahoo24h(data.symbol).catch(() => null),
		resolveLogoUrl(data.symbol).catch(() => null)
	]);
	const html = renderAlertHtml(data, series, logo);
	const text = renderAlertText(data, series);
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

function renderAlertHtml(a: AlertEmailData, series: TrendSeries | null, logo: string | null = null): string {
	const url = `${SITE_URL}${a.actionPath}`;
	const isUp = (a.changePercent ?? 0) >= 0;
	const arrow = isUp ? '▲' : '▼';
	const changeColor = isUp ? '#16a34a' : '#ea580c';
	const absPct = a.changePercent != null ? Math.abs(a.changePercent).toFixed(2) : null;
	const assetName = series?.name || a.symbol;
	const moveLine = absPct
		? `${isUp ? 'up' : 'down'} ${absPct}% ${a.isCrypto ? 'in the last 24 hours' : 'today'}`
		: '';
	const nowStr = new Date().toLocaleString('en-GB', {
		day: 'numeric', month: 'short', year: 'numeric',
		hour: '2-digit', minute: '2-digit', hour12: false,
		timeZone: 'Asia/Bangkok'
	});

	const chartUrl = series
		? buildTrendChartUrl(series, isUp)
		: a.price != null && a.dayLow != null && a.dayHigh != null && a.openPrice != null && a.previousClose != null
			? buildSparklineUrl({ dayLow: a.dayLow, dayHigh: a.dayHigh, openPrice: a.openPrice, previousClose: a.previousClose }, a.price, isUp)
			: null;

	const stat = (label: string, value: string): string =>
		`<td style="padding:12px 8px;text-align:center;width:33%">
			<span style="display:block;font-size:11px;color:#94a3b8;margin-bottom:2px">${label}</span>
			<span style="display:block;font-size:15px;font-weight:700;color:#0f2e33">${value}</span>
		</td>`;
	const high = series?.high ?? a.dayHigh;
	const low = series?.low ?? a.dayLow;
	const vol = series?.volume;
	const statsRow =
		high != null || low != null || vol != null
			? `<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;overflow:hidden;margin:0 0 20px"><tr>
				${stat('24h High', high != null ? fmtPrice(high) : '—')}
				${stat('24h Low', low != null ? fmtPrice(low) : '—')}
				${stat('24h Volume', vol != null ? fmtCompactUsd(vol) : '—')}
			</tr></table>`
			: '';

	return `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#eef1f2;border-radius:16px;overflow:hidden">
	<div style="background:#0f4d56;padding:18px 24px">
		<table style="width:100%;border-collapse:collapse"><tr>
			<td><img src="${SITE_URL}/logo-square.png" alt="" width="30" height="30" style="width:30px;height:30px;border-radius:8px;object-fit:cover;display:block"></td>
			<td style="padding-left:10px">
				<span style="display:block;font-size:15px;font-weight:700;color:#fff">ValphaSignet · Price Alert</span>
				<span style="display:block;font-size:11px;color:#99c9cc">Track everything, miss nothing.</span>
			</td>
			<td style="text-align:right;vertical-align:top">
				<span style="display:block;font-size:11px;color:#cde9eb">${nowStr} ICT</span>
			</td>
		</tr></table>
	</div>
	<div style="padding:24px">
		<table style="width:100%;border-collapse:collapse;margin-bottom:4px"><tr>
			${logoCellHtml(logo, a.symbol, 30)}
			<td style="vertical-align:middle">
				<span style="display:block;font-size:15px;font-weight:600;color:#0f2e33">${assetName}</span>
				<span style="display:block;font-size:34px;font-weight:800;color:#0f172a;margin:2px 0 4px">${a.price != null ? fmtPrice(a.price) : ''} ${absPct ? `<span style="font-size:16px;font-weight:700;color:${changeColor}">${arrow} ${absPct}%</span>` : ''}</span>
				${moveLine ? `<span style="display:block;font-size:13px;color:#64748b;margin-bottom:4px">${moveLine}</span>` : ''}
			</td>
		</tr></table>
		<span style="display:block;font-size:13px;color:#475569;line-height:1.5;margin-bottom:4px">Price approaching the level you're watching</span>
		${a.condition ? `<span style="display:block;font-size:12px;color:#64748b;margin-bottom:16px">We alerted you as the price reached your target — <strong style="color:#0f4d56">${a.condition}</strong></span>` : '<span style="display:block;height:12px"></span>'}
		${chartUrl ? `<span style="display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:#0f4d56;text-transform:uppercase;margin-bottom:6px">Price Trend — 24H</span>
		<div style="background:#fff;border-radius:12px;padding:8px;margin-bottom:12px;line-height:0"><img src="${chartUrl}" alt="${a.symbol} 24h trend" width="424" height="190" style="width:100%;max-width:424px;height:auto;display:block;border:0"></div>` : ''}
		${statsRow}
		<a href="${url}" style="display:block;text-align:center;background:#2e8d90;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View ${a.symbol} Chart →</a>
	</div>
	<div style="background:#0f4d56;padding:14px 24px;text-align:center">
		<span style="display:block;font-size:11px;color:#cde9eb;line-height:1.5">This data is provided by ValphaSignet to help you track the market faster and see the big picture more easily.</span>
		<span style="display:block;font-size:11px;font-weight:700;color:#fff;margin-top:4px">ValphaSignet — Smarter Insights. Better Decisions.</span>
	</div>
</div>`;
}

function renderAlertText(a: AlertEmailData, series: TrendSeries | null = null): string {
	const priceLine =
		a.price != null
			? `\n${fmtPrice(a.price)}${a.changePercent != null ? ` (${fmtPercent(a.changePercent)} ${a.isCrypto ? 'in the last 24 hours' : 'today'})` : ''}`
			: '';
	const targetLine = a.condition ? `\nTarget: ${a.condition} · Detected ${detectedAtIct()}` : '';
	const stats = series
		? `\n24h High: ${series.high != null ? fmtPrice(series.high) : '—'} · 24h Low: ${series.low != null ? fmtPrice(series.low) : '—'} · 24h Volume: ${series.volume != null ? fmtCompactUsd(series.volume) : '—'}`
		: '';
	return `${a.title}\n${series?.name || a.symbol}${priceLine}${targetLine}${stats}\n\n${a.message}\n\n${SITE_URL}${a.actionPath}`;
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
