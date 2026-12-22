import { Resend } from "resend"
import { env } from '$env/dynamic/private';

const RESEND_API_KEY = env.RESEND_API_KEY || ""
// Until you verify a custom domain in Resend, the only allowed sender is
// onboarding@resend.dev (and it can only deliver to your Resend account email).
const FROM = env.ALERT_EMAIL_FROM || "ValphaSignet Alerts <onboarding@resend.dev>"
// Public site origin — used for absolute links and the logo in emails (email
// clients can't load relative URLs).
const SITE_URL = (env.PUBLIC_SITE_URL || "https://www.valphasignet.xyz").replace(/\/$/, "")

/** Escape untrusted text (provider headlines, sources, URLs) for HTML markup. */
function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}



let client: Resend | null = null

function getClient(): Resend | null {
  if (!RESEND_API_KEY) return null
  if (!client) client = new Resend(RESEND_API_KEY)
  return client
}

export function isEmailConfigured(): boolean {
  return !!RESEND_API_KEY
}

/**
 * Alert emails sent today (rolling UTC day) for this user+rule — the caller
 * applies the tier cap (shared TIER_LIMITS.alertEmailsPerDay: free 1,
 * premium 5, investor 10). Mirrors the Worker's
 * `gateway/src/lib/email-push.ts:emailCountToday`, but keeps this side's
 * fail-open posture: returns 0 on error so a transient DB failure never
 * blocks a send.
 */
export async function emailCountToday(userId: string, ruleId: string): Promise<number> {
  const todayStart = new Date().toISOString().split("T")[0]
  try {
    const { supabaseAdmin } = await import("@/lib/db/supabase-client")
    // Cast through any: supabase-js v2.105 infers `never` for tables without
    // full Row index signatures (same reason db/* files use @ts-nocheck).
    const { count, error } = await (supabaseAdmin.from("email_logs") as any)
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("alert_rule_id", ruleId)
      .gte("sent_at", todayStart)
    if (error) return 0
    return count ?? 0
  } catch {
    return 0
  }
}

/**
 * Record a sent alert email so `emailCountToday` can count the rest of today.
 * Mirrors the Worker's `logEmailSent`. Best-effort: never throws.
 */
export async function logEmailSent(
  userId: string,
  ruleId: string,
  symbol: string,
  price: number | null,
): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/lib/db/supabase-client")
    await (supabaseAdmin.from("email_logs") as any).insert({
      user_id: userId,
      alert_rule_id: ruleId,
      symbol,
      triggered_price: price,
      status: "sent",
      error: null,
    })
  } catch (e) {
    console.error("[email] logEmailSent failed:", e)
  }
}

export interface AlertEmail {
  to: string
  symbol: string
  title: string
  message: string
  severity: string
  actionPath: string
  /** Optional richer context — rendered when provided. */
  companyName?: string
  sector?: string
  price?: number
  changePercent?: number
  /** Human-readable trigger condition, e.g. "> $1" or "crossed above $200". */
  condition?: string
  /** Crypto assets move 24/7 — switches the change window wording. */
  isCrypto?: boolean
}

function fmtPrice(n: number): string {
  return `$${n.toFixed(2)}`
}

function fmtPercent(n: number): string {
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`
}

/** Bangkok-time detection stamp (matches the LINE bubble's "Detected … ICT"). */
function detectedAtIct(): string {
  return `${new Date().toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok",
  })} ICT`
}

export interface TrendSeries {
  name: string
  times: number[]
  closes: number[]
  high?: number
  low?: number
  volume?: number
  price?: number
  changePercent?: number
}

/** Real 24h hourly series + meta from Yahoo (no API key). Null on failure. */
export interface YahooNewsItem {
  symbol: string
  headline: string
  url: string
  source?: string
  publishedAt?: string | null
}

/**
 * Top headlines for a symbol via Yahoo's public search endpoint (same one
 * the gateway's fetchYahooSymbolNews uses). Best-effort: no crumb dance on
 * the BFF — if Yahoo challenges, returns [] and the digest simply renders
 * without the news card for that symbol.
 */
export async function fetchYahooNews(symbol: string, limit = 2): Promise<YahooNewsItem[]> {
  try {
    const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&newsCount=${limit}&quotesCount=0`
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
      signal: AbortSignal.timeout(6_000),
    })
    if (!res.ok) return []
    const j = (await res.json()) as { news?: Array<{ title?: string; link?: string; publisher?: string; providerPublishTime?: number }> }
    return (j.news ?? [])
      .filter((n) => n.title && n.link)
      .slice(0, limit)
      .map((n) => ({
        symbol,
        headline: n.title!,
        url: n.link!,
        source: n.publisher || undefined,
        publishedAt: n.providerPublishTime ? new Date(n.providerPublishTime * 1000).toISOString() : null,
      }))
  } catch {
    return []
  }
}

export async function fetchYahoo24h(symbol: string): Promise<TrendSeries | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1h&range=1d`
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ValphaSignet/1.0)" },
      signal: AbortSignal.timeout(6_000),
    })
    if (!res.ok) return null
    const j = (await res.json()) as {
      chart?: { result?: Array<{ timestamp?: number[]; indicators?: { quote?: Array<{ close?: (number | null)[] }> }; meta?: Record<string, unknown> }> }
    }
    const r = j.chart?.result?.[0]
    if (!r) return null
    const rawCloses = r.indicators?.quote?.[0]?.close ?? []
    const times: number[] = []
    const closes: number[] = []
    for (let i = 0; i < rawCloses.length && i < (r.timestamp?.length ?? 0); i++) {
      const v = rawCloses[i]
      if (typeof v === "number" && Number.isFinite(v)) {
        times.push(r.timestamp![i])
        closes.push(v)
      }
    }
    if (closes.length < 5) return null
    const meta = r.meta ?? {}
    const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined)
    return {
      name: (typeof meta.shortName === "string" && meta.shortName) || (typeof meta.longName === "string" && meta.longName) || symbol,
      times,
      closes,
      high: num(meta.regularMarketDayHigh),
      low: num(meta.regularMarketDayLow),
      volume: num(meta.regularMarketVolume),
      price: num(meta.regularMarketPrice),
      changePercent: num(meta.regularMarketChangePercent),
    }
  } catch {
    return null
  }
}

/** Compact USD: $42.68B / $1.2M / $980K. */
export function fmtCompactUsd(n: number): string {
  if (!Number.isFinite(n)) return "—"
  if (Math.abs(n) >= 1e12) return `$${(n / 1e12).toFixed(2)}T`
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`
  if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(2)}K`
  return `$${n.toFixed(2)}`
}

// ─── Stock logos (email-safe PNGs — SVGs don't render in Gmail/Outlook) ────

const FMP_IMAGE_BASE = "https://financialmodelingprep.com/image-stock"

/** Resolve an email-safe PNG logo for a symbol (stocks + crypto); null if none. */
export async function resolveLogoUrl(symbol: string): Promise<string | null> {
  try {
    const url = `${FMP_IMAGE_BASE}/${encodeURIComponent(symbol.toUpperCase())}.png`
    const res = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(4_000) })
    return res.ok && (res.headers.get("content-type") || "").includes("image") ? url : null
  } catch {
    return null
  }
}

const BADGE_COLORS = ["#0d9488", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#65a30d", "#0284c7", "#4f46e5"]

function badgeColor(seed: string): string {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0
  return BADGE_COLORS[h % BADGE_COLORS.length]
}

/** Colored initials badge (StockAvatar-style) — the no-logo fallback. */
function badgeHtml(symbol: string, size: number): string {
  const initials = symbol.replace(/[^A-Z0-9]/gi, "").slice(0, 2).toUpperCase() || "?"
  const fontSize = Math.max(9, Math.round(size * 0.42))
  return `<table style="border-collapse:separate"><tr><td width="${size}" height="${size}" style="width:${size}px;height:${size}px;background:${badgeColor(symbol)};border-radius:${Math.round(size / 4)}px;text-align:center;vertical-align:middle;font-size:${fontSize}px;font-weight:700;color:#fff;font-family:Arial,sans-serif">${initials}</td></tr></table>`
}

/** Logo table cell: PNG when available, initials badge otherwise. */
function logoCellHtml(logo: string | null | undefined, symbol: string, size: number): string {
  const img = logo
    ? `<img src="${logo}" alt="" width="${size}" height="${size}" style="width:${size}px;height:${size}px;border-radius:${Math.round(size / 5)}px;display:block;border:0">`
    : badgeHtml(symbol, size)
  return `<td width="${size + 6}" style="width:${size + 6}px;vertical-align:middle;padding-right:8px">${img}</td>`
}

/** Labeled 24h area chart (QuickChart). */
export function buildTrendChartUrl(series: TrendSeries, isUp: boolean): string {  const accentColor = isUp ? "#16a34a" : "#ea580c"
  const fillColor = isUp ? "rgba(22,163,74,0.10)" : "rgba(234,88,12,0.10)"
  const step = Math.max(1, Math.ceil(series.closes.length / 7))
  const labels = series.times.map((t, i) =>
    i % step === 0
      ? new Date(t * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })
      : ""
  )
  const chartConfig = {
    type: "line",
    data: {
      labels,
      datasets: [{
        data: series.closes,
        borderColor: accentColor,
        borderWidth: 2,
        fill: true,
        backgroundColor: fillColor,
        pointRadius: 0,
        tension: 0.35,
      }],
    },
    options: {
      legend: { display: false },
      formatNumber: true,
      scales: {
        xAxes: [{ ticks: { fontColor: "#94a3b8", fontSize: 10, maxRotation: 0 }, gridLines: { display: false } }],
        yAxes: [{ ticks: { fontColor: "#94a3b8", fontSize: 10, maxTicksLimit: 4 }, gridLines: { color: "#e2e8f0" } }],
      },
      layout: { padding: 6 },
    },
  }
  return `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartConfig))}&w=440&h=190&bkg=white`
}

/** Derive the subject from live data; falls back to the caller's title. */
function alertSubject(a: AlertEmail): string {
  if (a.changePercent == null) return a.title
  const arrow = a.changePercent >= 0 ? "▲" : "▼"
  const absPct = Math.abs(a.changePercent).toFixed(2)
  return `VALPHASIGNET · ${a.symbol} ${arrow} ${absPct}% — Price Alert`
}

function renderHtml(a: AlertEmail, series: TrendSeries | null = null, logo: string | null = null): string {
  const url = `${SITE_URL}${a.actionPath}`
  const isUp = (a.changePercent ?? 0) >= 0
  const arrow = isUp ? "▲" : "▼"
  const changeColor = isUp ? "#16a34a" : "#ea580c"
  const absPct = a.changePercent != null ? Math.abs(a.changePercent).toFixed(2) : null
  const assetName = series?.name || [a.companyName, a.sector].filter(Boolean).join(" · ") || a.symbol
  const moveLine = absPct
    ? `${isUp ? "up" : "down"} ${absPct}% ${a.isCrypto ? "in the last 24 hours" : "today"}`
    : ""
  const nowStr = new Date().toLocaleString("en-GB", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: false,
    timeZone: "Asia/Bangkok",
  })
  const chartUrl = series ? buildTrendChartUrl(series, isUp) : null

  const stat = (label: string, value: string): string =>
    `<td style="padding:12px 8px;text-align:center;width:33%">
      <span style="display:block;font-size:11px;color:#94a3b8;margin-bottom:2px">${label}</span>
      <span style="display:block;font-size:15px;font-weight:700;color:#0f2e33">${value}</span>
    </td>`
  const high = series?.high
  const low = series?.low
  const vol = series?.volume
  const statsRow =
    high != null || low != null || vol != null
      ? `<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;overflow:hidden;margin:0 0 20px"><tr>
          ${stat("24h High", high != null ? fmtPrice(high) : "—")}
          ${stat("24h Low", low != null ? fmtPrice(low) : "—")}
          ${stat("24h Volume", vol != null ? fmtCompactUsd(vol) : "—")}
        </tr></table>`
      : ""

  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#eef1f2;border-radius:16px;overflow:hidden">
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
          <span style="display:block;font-size:34px;font-weight:800;color:#0f172a;margin:2px 0 4px">${a.price != null ? fmtPrice(a.price) : ""} ${absPct ? `<span style="font-size:16px;font-weight:700;color:${changeColor}">${arrow} ${absPct}%</span>` : ""}</span>
          ${moveLine ? `<span style="display:block;font-size:13px;color:#64748b;margin-bottom:4px">${moveLine}</span>` : ""}
        </td>
      </tr></table>
      <span style="display:block;font-size:13px;color:#475569;line-height:1.5;margin-bottom:4px">Price approaching the level you're watching</span>
      ${a.condition ? `<span style="display:block;font-size:12px;color:#64748b;margin-bottom:16px">We alerted you as the price reached your target — <strong style="color:#0f4d56">${a.condition}</strong></span>` : '<span style="display:block;height:12px"></span>'}
      ${chartUrl ? `<span style="display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:#0f4d56;text-transform:uppercase;margin-bottom:6px">Price Trend — 24H</span>
      <div style="background:#fff;border-radius:12px;padding:8px;margin-bottom:12px;line-height:0"><img src="${chartUrl}" alt="${a.symbol} 24h trend" width="424" height="190" style="width:100%;max-width:424px;height:auto;display:block;border:0"></div>` : ""}
      ${statsRow}
      <a href="${url}" style="display:block;text-align:center;background:#2e8d90;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View ${a.symbol} Chart →</a>
    </div>
    <div style="background:#0f4d56;padding:14px 24px;text-align:center">
      <span style="display:block;font-size:11px;color:#cde9eb;line-height:1.5">This data is provided by ValphaSignet to help you track the market faster and see the big picture more easily.</span>
      <span style="display:block;font-size:11px;font-weight:700;color:#fff;margin-top:4px">ValphaSignet — Smarter Insights. Better Decisions.</span>
    </div>
  </div>`
}

function renderText(a: AlertEmail, series: TrendSeries | null = null): string {
  const priceLine = a.price != null
    ? `\n${fmtPrice(a.price)}${a.changePercent != null ? ` (${fmtPercent(a.changePercent)} ${a.isCrypto ? "in the last 24 hours" : "today"})` : ""}`
    : ""
  const targetLine = a.condition ? `\nTarget: ${a.condition} · Detected ${detectedAtIct()}` : ""
  const stats = series
    ? `\n24h High: ${series.high != null ? fmtPrice(series.high) : "—"} · 24h Low: ${series.low != null ? fmtPrice(series.low) : "—"} · 24h Volume: ${series.volume != null ? fmtCompactUsd(series.volume) : "—"}`
    : ""
  return `${a.title}\n${series?.name || a.symbol}${priceLine}${targetLine}${stats}\n\n${a.message}\n\n${SITE_URL}${a.actionPath}`
}

/** Send a single alert email. No-ops (returns skipped) if RESEND_API_KEY is unset. */
export async function sendAlertEmail(a: AlertEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }
  try {
    const [series, logo] = await Promise.all([
      fetchYahoo24h(a.symbol).catch(() => null),
      resolveLogoUrl(a.symbol).catch(() => null)
    ])
    const { error } = await c.emails.send({
      from: FROM,
      to: a.to,
      subject: alertSubject(a),
      html: renderHtml(a, series, logo),
      text: renderText(a, series),
    })
    if (error) {
      console.error("[email] send failed:", error)
      return { error }
    }
    return { ok: true }
  } catch (e) {
    console.error("[email] send threw:", e)
    return { error: e }
  }
}

// ---------------------------------------------------------------------------
// Daily Digest Email
// ---------------------------------------------------------------------------

export interface DigestMover {
  symbol: string
  name?: string
  changePercent: number
  price?: number
  /** Email-safe PNG logo (resolved at digest-build time). */
  logo?: string | null
}

export interface DigestIndex {
  symbol: string
  label: string
  price?: number
  changePercent?: number
}

export interface DigestEmail {
  to: string
  date: string
  gainers: DigestMover[]
  losers: DigestMover[]
  bigMovers: DigestMover[]
  isFreeTier?: boolean
  totalHoldings?: number
  marketBriefing?: string | null
  portfolio?: { value: number; dayChangePct: number; dayChangeUsd: number }
  indices?: DigestIndex[]
  /** Tracked (watchlist) movers — symbols the user follows without owning. */
  watchlist?: DigestMover[]
  /** Top headline per tracked symbol (Yahoo) — "Your stocks in the news". */
  news?: YahooNewsItem[]
}

function renderMoverRow(m: DigestMover, opts: { light?: boolean } = {}): string {
  const up = m.changePercent >= 0
  const color = up ? "#16a34a" : "#ea580c"
  const arrow = up ? "▲" : "▼"
  const priceStr = m.price != null ? `${fmtPrice(m.price)}` : ""
  const nameStr = m.name ? `<span style="display:block;font-size:11px;color:#94a3b8;margin-top:1px">${m.name}</span>` : ""
  return `
    <tr>
      ${logoCellHtml(m.logo, m.symbol, 22)}
      <td style="padding:10px 0;border-bottom:1px solid #e8ecef">
        <span style="display:block;font-weight:700;color:#0f2e33;font-size:14px">${m.symbol}</span>
        ${nameStr}
      </td>
      <td style="padding:10px 0;border-bottom:1px solid #e8ecef;text-align:right;vertical-align:top">
        ${priceStr ? `<span style="color:#475569;margin-right:10px;font-size:13px">${priceStr}</span>` : ""}
        <span style="font-weight:700;color:${color};font-size:13px">${arrow} ${fmtPercent(m.changePercent)}</span>
      </td>
    </tr>`
}

/** Convert the AI briefing (markdown-ish) to styled HTML for email (light theme). */
function renderBriefingHtml(briefing: string): string {
  const lines = briefing.split("\n").filter((l) => l.trim())
  const html: string[] = []
  let inList = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith("## ")) {
      if (inList) { html.push("</ul>"); inList = false }
      html.push(`<p style="font-size:12px;font-weight:700;color:#0f4d56;text-transform:uppercase;letter-spacing:.5px;margin:16px 0 6px">${trimmed.slice(3)}</p>`)
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      if (!inList) { html.push('<ul style="margin:0;padding:0;list-style:none">'); inList = true }
      html.push(`<li style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 6px;padding-left:14px;position:relative"><span style="position:absolute;left:0;color:#2e8d90">•</span>${trimmed.slice(2)}</li>`)
    } else if (trimmed) {
      if (inList) { html.push("</ul>"); inList = false }
      html.push(`<p style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 8px">${trimmed}</p>`)
    }
  }
  if (inList) html.push("</ul>")
  return html.join("\n")
}

function renderIndexCell(idx: DigestIndex): string {
	const up = (idx.changePercent ?? 0) >= 0
	const color = up ? "#16a34a" : "#ea580c"
	const arrow = up ? "▲" : "▼"
	return `<td style="width:20%;padding:10px 6px;text-align:center;background:#fff;border:1px solid #e8ecef">
    <span style="display:block;font-size:10px;font-weight:700;color:#0f4d56;letter-spacing:.3px">${idx.label}</span>
    <span style="display:block;font-size:12px;font-weight:700;color:#0f2e33;margin-top:3px">${idx.price != null ? fmtCompactUsd(idx.price) : "—"}</span>
    ${idx.changePercent != null ? `<span style="display:block;font-size:10px;font-weight:700;color:${color};margin-top:2px">${arrow} ${fmtPercent(idx.changePercent)}</span>` : ""}
  </td>`
}

/** Watchlist movers card — tracked stocks (not held). */
function renderWatchlistCard(watchlist?: DigestMover[]): string {
	if (!watchlist || watchlist.length === 0) return ""
	return `
	<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;margin-bottom:16px">
		<tr><td colspan="3" style="padding:12px 16px 0;font-size:11px;font-weight:700;color:#0f4d56;text-transform:uppercase;letter-spacing:.5px">Watchlist Movers — stocks you're tracking</td></tr>
		<tr><td colspan="3" style="padding:0 16px"><table style="width:100%;border-collapse:collapse">${watchlist.slice(0, 5).map((m) => renderMoverRow(m, { light: true })).join("")}</table></td></tr>
		<tr><td colspan="3" style="padding:4px 16px 12px"></td></tr>
	</table>`
}

function renderDigestHtml(d: DigestEmail): string {
  const isUp = (d.portfolio?.dayChangePct ?? 0) >= 0
  const changeColor = isUp ? "#16a34a" : "#ea580c"
  const arrow = isUp ? "▲" : "▼"

  const portfolioCard = d.portfolio
    ? `<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;margin-bottom:16px"><tr>
        <td style="padding:16px 20px">
          <span style="display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:#94a3b8;text-transform:uppercase">Total Portfolio Value</span>
          <span style="display:block;font-size:30px;font-weight:800;color:#0f172a;margin:4px 0 2px">${fmtPrice(d.portfolio.value)}</span>
          <span style="display:block;font-size:13px;font-weight:700;color:${changeColor}">${arrow} ${fmtPercent(d.portfolio.dayChangePct)} · ${d.portfolio.dayChangeUsd >= 0 ? "+" : "−"}${fmtPrice(Math.abs(d.portfolio.dayChangeUsd))} today</span>
        </td>
      </tr></table>`
    : ""

  const indicesStrip = d.indices && d.indices.length > 0
    ? `<table style="width:100%;border-collapse:collapse;margin-bottom:16px"><tr>${d.indices.map(renderIndexCell).join("")}</tr></table>`
    : ""

  // Free tier: single "Top Movers" list + upgrade CTA.
  if (d.isFreeTier) {
    const remaining = Math.max(0, (d.totalHoldings ?? 0) - d.gainers.length)
    return `
    <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#eef1f2;border-radius:16px;overflow:hidden">
      <div style="background:#0f4d56;padding:18px 24px">
        <table style="width:100%;border-collapse:collapse"><tr>
          <td><img src="${SITE_URL}/logo-square.png" alt="" width="30" height="30" style="width:30px;height:30px;border-radius:8px;object-fit:cover;display:block"></td>
          <td style="padding-left:10px">
            <span style="display:block;font-size:15px;font-weight:700;color:#fff">ValphaSignet · Daily Digest</span>
            <span style="display:block;font-size:11px;color:#99c9cc">Track everything, miss nothing.</span>
          </td>
          <td style="text-align:right;vertical-align:top"><span style="display:block;font-size:11px;color:#cde9eb">${d.date}</span></td>
        </tr></table>
      </div>
      <div style="padding:24px">
        <span style="display:block;font-size:20px;font-weight:800;color:#0f172a;margin-bottom:4px">Daily Market Summary (Market Close)</span>
        <span style="display:block;font-size:13px;color:#64748b;margin-bottom:16px">Hello — here's your portfolio summary for today.</span>
        ${portfolioCard}
        ${indicesStrip}
        <span style="display:block;font-size:15px;font-weight:700;color:#0f2e33;margin-bottom:8px">Top Movers in Your Portfolio</span>
        <table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;margin-bottom:16px">
          <tr><td colspan="3" style="padding:12px 16px 0;font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.5px">Biggest Movers</td></tr>
          <tr><td colspan="3" style="padding:0 16px"><table style="width:100%;border-collapse:collapse">${d.gainers.map((m) => renderMoverRow(m, { light: true })).join("")}</table></td></tr>
          <tr><td colspan="3" style="padding:4px 16px 12px"></td></tr>
        </table>
        ${renderWatchlistCard(d.watchlist)}
        ${d.marketBriefing ? `<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;margin-bottom:16px"><tr><td style="padding:14px 16px"><p style="font-size:13px;font-weight:700;color:#0f4d56;margin:0 0 8px">AI Market Insight</p>${renderBriefingHtml(d.marketBriefing)}</td></tr></table>` : ""}
        ${remaining > 0 ? `
        <a href="${SITE_URL}/settings" style="display:block;text-align:center;background:#f59e0b;color:#0f172a;text-decoration:none;padding:14px;border-radius:10px;font-size:14px;font-weight:700;margin-bottom:12px">
          You have ${remaining} more holdings — Upgrade to Premium →
        </a>` : ""}
        <a href="${SITE_URL}/analytics" style="display:block;text-align:center;background:#2e8d90;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View Portfolio & Charts →</a>
      </div>
      <div style="background:#0f4d56;padding:14px 24px;text-align:center">
        <span style="display:block;font-size:11px;color:#cde9eb;line-height:1.5">This data is provided by ValphaSignet to help you track the market faster and see the big picture more easily.</span>
        <span style="display:block;font-size:11px;font-weight:700;color:#fff;margin-top:4px">ValphaSignet — Smarter Insights. Better Decisions.</span>
      </div>
    </div>`
  }

  // Premium: gainers + losers side-by-side (top 4 each).
  const g = d.gainers.slice(0, 4)
  const l = d.losers.slice(0, 4)
  const moversCard = (g.length > 0 || l.length > 0)
    ? `<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;margin-bottom:16px">
        <tr>
          <td style="width:50%;padding:12px 16px 0;font-size:11px;font-weight:700;color:#16a34a;text-transform:uppercase;letter-spacing:.5px">Top Gainers</td>
          <td style="width:50%;padding:12px 16px 0;font-size:11px;font-weight:700;color:#ea580c;text-transform:uppercase;letter-spacing:.5px">Top Losers</td>
        </tr>
        <tr>
          <td style="vertical-align:top;padding:0 16px"><table style="width:100%;border-collapse:collapse">${g.map((m) => renderMoverRow(m, { light: true })).join("")}</table></td>
          <td style="vertical-align:top;padding:0 16px"><table style="width:100%;border-collapse:collapse">${l.map((m) => renderMoverRow(m, { light: true })).join("")}</table></td>
        </tr>
      </table>`
    : ""

  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#eef1f2;border-radius:16px;overflow:hidden">
    <div style="background:#0f4d56;padding:18px 24px">
      <table style="width:100%;border-collapse:collapse"><tr>
        <td><img src="${SITE_URL}/logo-square.png" alt="" width="30" height="30" style="width:30px;height:30px;border-radius:8px;object-fit:cover;display:block"></td>
        <td style="padding-left:10px">
          <span style="display:block;font-size:15px;font-weight:700;color:#fff">ValphaSignet · Daily Digest</span>
          <span style="display:block;font-size:11px;color:#99c9cc">Track everything, miss nothing.</span>
        </td>
        <td style="text-align:right;vertical-align:top"><span style="display:block;font-size:11px;color:#cde9eb">${d.date}</span></td>
      </tr></table>
    </div>
    <div style="padding:24px">
      <span style="display:block;font-size:20px;font-weight:800;color:#0f172a;margin-bottom:4px">Daily Market Summary (Market Close)</span>
      <span style="display:block;font-size:13px;color:#64748b;margin-bottom:16px">Hello — here's your portfolio summary at market close.</span>
      ${portfolioCard}
      ${indicesStrip}
      <table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr>
        <td style="font-size:15px;font-weight:700;color:#0f2e33">Top Movers in Your Portfolio</td>
        <td style="text-align:right"><a href="${SITE_URL}/analytics" style="font-size:12px;color:#2e8d90;text-decoration:none;font-weight:600">View all →</a></td>
      </tr></table>
      ${moversCard}
      ${renderWatchlistCard(d.watchlist)}
      ${d.news && d.news.length > 0
        ? `<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;margin-bottom:16px"><tr><td style="padding:14px 16px">
            <p style="font-size:13px;font-weight:700;color:#0f4d56;margin:0 0 10px">Your Stocks in the News</p>
            ${d.news.map((n) => `<p style="font-size:12px;margin:0 0 8px;line-height:1.5">
              ${/^https?:\/\//i.test(String(n.url ?? "")) ? `<a href="${escHtml(n.url)}" style="color:#0f2e33;font-weight:600;text-decoration:none" rel="noopener noreferrer"><strong>${escHtml(n.symbol)}</strong> — ${escHtml(n.headline)}</a>` : `<strong>${escHtml(n.symbol)}</strong> — ${escHtml(n.headline)}`}
              <span style="color:#94a3b8;font-size:11px">${n.source ? ` · ${escHtml(n.source)}` : ""}</span>
            </p>`).join("")}
          </td></tr></table>`
        : ""}
      ${d.marketBriefing ? `<table style="width:100%;border-collapse:separate;border-spacing:0;background:#fff;border-radius:12px;margin-bottom:16px"><tr><td style="padding:14px 16px"><p style="font-size:13px;font-weight:700;color:#0f4d56;margin:0 0 8px">AI Market Insight</p>${renderBriefingHtml(d.marketBriefing)}</td></tr></table>` : ""}
      ${d.bigMovers.length > 0
        ? `<p style="font-size:12px;color:#b45309;margin-bottom:16px">${d.bigMovers.length} position${d.bigMovers.length > 1 ? "s" : ""} moved <strong>more than 5%</strong> today</p>`
        : ""}
      <a href="${SITE_URL}/analytics" style="display:block;text-align:center;background:#2e8d90;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View Portfolio & Charts →</a>
    </div>
    <div style="background:#0f4d56;padding:14px 24px;text-align:center">
      <span style="display:block;font-size:11px;color:#cde9eb;line-height:1.5">This data is provided by ValphaSignet to help you track the market faster and see the big picture more easily.</span>
      <span style="display:block;font-size:11px;font-weight:700;color:#fff;margin-top:4px">ValphaSignet — Smarter Insights. Better Decisions.</span>
    </div>
  </div>`
}

function renderDigestText(d: DigestEmail): string {
  const lines: string[] = [`Daily Digest — ${d.date}`, ""]
  if (d.portfolio) {
    lines.push(`Portfolio: ${fmtPrice(d.portfolio.value)} (${fmtPercent(d.portfolio.dayChangePct)} / ${d.portfolio.dayChangeUsd >= 0 ? "+" : "−"}${fmtPrice(Math.abs(d.portfolio.dayChangeUsd))} today)`)
  }
  if (d.indices && d.indices.length > 0) {
    lines.push("", "Market:")
    for (const i of d.indices) lines.push(`  ${i.label} ${i.price != null ? fmtPrice(i.price) : "—"}${i.changePercent != null ? ` (${fmtPercent(i.changePercent)})` : ""}`)
  }
  lines.push("")
  if (d.marketBriefing) {
    lines.push("=== Market Briefing ===")
    lines.push(d.marketBriefing)
    lines.push("")
  }
  if (d.isFreeTier) {
    lines.push("Your top movers:")
    for (const m of d.gainers) lines.push(`  ${m.symbol} ${fmtPercent(m.changePercent)}`)
    const remaining = Math.max(0, (d.totalHoldings ?? 0) - d.gainers.length)
    if (remaining > 0) lines.push("", `You have ${remaining} more holdings.`, "Upgrade to Premium to see them all.")
    lines.push("", `${SITE_URL}/settings`)
    return lines.join("\n")
  }
  if (d.gainers.length) {
    lines.push("Top Gainers:")
    for (const m of d.gainers) lines.push(`  ${m.symbol} ${fmtPercent(m.changePercent)}`)
  }
  if (d.losers.length) {
    lines.push("", "Top Losers:")
    for (const m of d.losers) lines.push(`  ${m.symbol} ${fmtPercent(m.changePercent)}`)
  }
  if (d.bigMovers.length) {
    lines.push("", `${d.bigMovers.length} position(s) moved >5% today`)
  }
  if (d.watchlist && d.watchlist.length > 0) {
    lines.push("", "Watchlist movers (tracked stocks):")
    for (const m of d.watchlist.slice(0, 3)) lines.push(`  ${m.symbol} ${fmtPercent(m.changePercent)}`)
  }
  if (d.news && d.news.length > 0) {
    lines.push("", "Your stocks in the news:")
    for (const n of d.news) lines.push(`  ${n.symbol} — ${n.headline} (${n.url})`)
  }
  lines.push("", `${SITE_URL}/analytics`)
  return lines.join("\n")
}

export async function sendDigestEmail(d: DigestEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }
  try {
    const { error } = await c.emails.send({
      from: FROM,
      to: d.to,
      subject: `ValphaSignet Daily Digest — ${d.date}`,
      html: renderDigestHtml(d),
      text: renderDigestText(d),
    })
    if (error) {
      console.error("[email] digest send failed:", error)
      return { error }
    }
    return { ok: true }
  } catch (e) {
    console.error("[email] digest send threw:", e)
    return { error: e }
  }
}

// ─── Support / Contact Email ──────────────────────────────────────

export interface SupportEmail {
  name: string
  email: string
  topic: string
  message: string
  /** Optional plan cadence for Investor activation requests. */
  cadence?: string
  /** Investor-tier "priority support" — ⭐ prefix + plan line in the body. */
  priority?: boolean
  /** Sender's plan label, surfaced in the body for triage context. */
  tierLabel?: string
}

const SUPPORT_EMAIL = env.SUPPORT_EMAIL || "valtherosz@gmail.com"

/**
 * Send a support / Investor-activation request to the owner's inbox.
 * `replyTo` is set to the sender's address so replies land with the
 * requester — BUT Resend overrides `reply_to` to the account owner when
 * sending from the unverified onboarding@resend.dev address, so the
 * sender's email is ALSO baked into the subject and the first body line
 * (copy-pasteable no matter what the provider does with headers).
 */
export async function sendSupportEmail(s: SupportEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }
  try {
    const { error } = await c.emails.send({
      from: FROM,
      to: SUPPORT_EMAIL,
      replyTo: s.email,
      subject: `[Support]${s.priority ? " ⭐ PRIORITY" : ""} ${s.topic} — ${s.name} <${s.email}>`,
      text: [
        `Reply to this address: ${s.email}`,
        `Topic: ${s.topic}`,
        s.cadence ? `Plan: Investor ${s.cadence}` : "",
        `Name: ${s.name}`,
        `Email: ${s.email}`,
        s.tierLabel ? `Sender plan: ${s.tierLabel}` : "",
        "",
        s.message,
      ].filter(Boolean).join("\n"),
    })
    if (error) {
      console.error("[email] support send failed:", error)
      return { error }
    }
    return { ok: true }
  } catch (e) {
    console.error("[email] support send threw:", e)
    return { error: e }
  }
}

// ─── Economic Event Email ───────────────────────────────────────────

export interface EconomicEmail {
  to: string
  currency: string
  title: string
  impact: string
  date: string
  forecast: string
  previous: string
  aiInsight?: string | null
}

export async function sendEconomicEmail(e: EconomicEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }

  const impactColors: Record<string, string> = {
    High: "#dc2626",
    Medium: "#ea580c",
    Low: "#64748b",
    Holiday: "#2563eb",
  }
  const color = impactColors[e.impact] ?? "#64748b"
  const time = new Date(e.date).toLocaleTimeString("en-US", {
    hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/New_York"
  })

  const html = `<div style="font-family:Inter,system-ui,Arial,sans-serif;max-width:520px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0">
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
          <p style="font-size:15px;font-weight:600;margin:0">${e.forecast || "—"}</p>
        </div>
        <div>
          <p style="font-size:11px;color:#94a3b8;margin:0 0 2px">Previous</p>
          <p style="font-size:15px;color:#64748b;font-weight:600;margin:0">${e.previous || "—"}</p>
        </div>
      </div>
      ${e.aiInsight ? `
      <div style="background:#f8fafc;border-radius:8px;padding:12px 16px;margin-bottom:16px">
        <p style="font-size:13px;color:#475569;margin:0;line-height:1.5">🤖 ${e.aiInsight}</p>
      </div>` : ""}
      <a href="${SITE_URL}/calendar" style="display:inline-block;background:#0d9488;color:#fff;text-decoration:none;padding:10px 24px;border-radius:8px;font-size:14px;font-weight:600">View Calendar →</a>
    </div>
    <div style="padding:12px 24px;border-top:1px solid #e2e8f0">
      <a href="${SITE_URL}/settings" style="font-size:11px;color:#94a3b8;text-decoration:none">Manage email preferences</a>
    </div>
  </div>`

  const text = `${e.impact} Impact — ${e.currency}
${e.title}
Time: ${time} ET
Forecast: ${e.forecast || "—"}
Previous: ${e.previous || "—"}
${e.aiInsight ? `\nAI: ${e.aiInsight}\n` : ""}
View: ${SITE_URL}/calendar`

  try {
    const { error } = await c.emails.send({
      from: FROM,
      to: e.to,
      subject: `${e.impact} Impact: ${e.currency} ${e.title}`,
      html,
      text,
    })
    if (error) {
      console.error("[email] economic send failed:", error)
      return { error }
    }
    return { ok: true }
  } catch (e) {
    console.error("[email] economic send threw:", e)
    return { error: e }
  }
}
