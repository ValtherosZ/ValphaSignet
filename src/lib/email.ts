import { Resend } from "resend"
import { env } from '$env/dynamic/private';

const RESEND_API_KEY = env.RESEND_API_KEY || ""
// Until you verify a custom domain in Resend, the only allowed sender is
// onboarding@resend.dev (and it can only deliver to your Resend account email).
const FROM = env.ALERT_EMAIL_FROM || "ValphaSignet Alerts <onboarding@resend.dev>"
// Public site origin — used for absolute links and the logo in emails (email
// clients can't load relative URLs).
const SITE_URL = (env.PUBLIC_SITE_URL || "https://www.valphasignet.xyz").replace(/\/$/, "")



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
 * Once-per-day email dedup for alert rules. Mirrors the Worker's
 * `gateway/src/lib/email-push.ts:wasEmailedToday` — checks the `email_logs`
 * table for an existing send to this user+rule today. Prevents fundamentals
 * rules (rsi/pe/…) from emailing on every cooldown re-trigger.
 *
 * Returns false on any error so a transient DB failure never blocks a send.
 */
export async function wasEmailedToday(userId: string, ruleId: string): Promise<boolean> {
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
    if (error) return false
    return (count ?? 0) > 0
  } catch {
    return false
  }
}

/**
 * Record a sent alert email so `wasEmailedToday` can dedup the rest of today.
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

/** Derive the subject from live data; falls back to the caller's title. */
function alertSubject(a: AlertEmail): string {
  if (a.changePercent == null) return a.title
  const arrow = a.changePercent >= 0 ? "▲" : "▼"
  const absPct = Math.abs(a.changePercent).toFixed(2)
  return `VALPHASIGNET · ${a.symbol} ${arrow} ${absPct}% — Price Alert`
}

/** Brand header: square logo + wordmark, matching the web app navbar/sidebar. */
function renderHeader(): string {
  return `
    <div style="padding:20px 24px;border-bottom:1px solid #1e293b">
      <table cellpadding="0" cellspacing="0"><tr>
        <td><img src="${SITE_URL}/logo-square.png" alt="" width="36" height="36" style="width:36px;height:36px;border-radius:9px;object-fit:cover;display:block"></td>
        <td style="padding-left:10px"><span style="font-size:17px;font-weight:700;color:#fff;vertical-align:middle">ValphaSignet</span></td>
      </tr></table>
    </div>`
}

function renderHtml(a: AlertEmail): string {
  const url = `${SITE_URL}${a.actionPath}`
  const subtitle = [a.companyName, a.sector].filter(Boolean).join(" · ")
  const isUp = (a.changePercent ?? 0) >= 0
  const arrow = isUp ? "▲" : "▼"
  const changeColor = isUp ? "#16a34a" : "#ea580c"
  const changeBg = isUp ? "#dcfce7" : "#ffedd5"
  const absPct = a.changePercent != null ? Math.abs(a.changePercent).toFixed(2) : null
  const moveLine = absPct
    ? `${isUp ? "up" : "down"} ${absPct}% ${a.isCrypto ? "in the last 24 hours" : "today"}`
    : ""
  const trendLabel = a.isCrypto ? "Price Trend · 24H" : "Price Trend · Today"
  const trendText = (a.changePercent ?? 0) > 0 ? "Bullish" : (a.changePercent ?? 0) < 0 ? "Bearish" : "Neutral"

  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#0f172a;border-radius:16px;overflow:hidden">
    ${renderHeader()}
    <div style="background:#0d9488;padding:20px 24px">
      <span style="display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:#99f6e4;margin-bottom:6px">VALPHASIGNET · MARKET ALERT</span>
      <table style="width:100%;border-collapse:collapse"><tr>
        <td style="vertical-align:middle">
          <span style="display:block;font-size:24px;font-weight:800;color:#fff">${a.symbol}</span>
          ${subtitle ? `<span style="display:block;font-size:12px;color:#ccfbf1;margin-top:2px">${subtitle}</span>` : ""}
        </td>
        <td style="vertical-align:middle;text-align:right">
          <span style="display:inline-block;background:${changeBg};color:${changeColor};font-size:14px;font-weight:700;padding:5px 12px;border-radius:999px">${arrow}${absPct ?? ""}${absPct ? "%" : ""}</span>
        </td>
      </tr></table>
    </div>
    <div style="padding:24px">
      ${a.price != null ? `<span style="display:block;font-size:28px;font-weight:800;color:#fff;margin-bottom:2px">${fmtPrice(a.price)}</span>` : ""}
      ${moveLine ? `<span style="display:block;font-size:13px;color:#94a3b8;margin-bottom:18px">${moveLine}</span>` : ""}
      <div style="border-top:1px solid #1e293b;padding-top:16px;margin-bottom:16px">
        <span style="display:block;font-size:11px;font-weight:700;letter-spacing:.5px;color:#0d9488;text-transform:uppercase;margin-bottom:6px">Price Alert</span>
        <span style="display:block;font-size:14px;color:#cbd5e1;line-height:1.5;margin-bottom:2px">Price approaching the level you're watching</span>
        ${a.condition ? `<span style="display:block;font-size:12px;color:#94a3b8;margin-top:2px">Target: ${a.condition} · Detected ${detectedAtIct()}</span>` : ""}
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
  </div>`
}

function renderText(a: AlertEmail): string {
  const priceLine = a.price != null
    ? `\n${fmtPrice(a.price)}${a.changePercent != null ? ` (${fmtPercent(a.changePercent)} ${a.isCrypto ? "in the last 24 hours" : "today"})` : ""}`
    : ""
  const targetLine = a.condition ? `\nTarget: ${a.condition} · Detected ${detectedAtIct()}` : ""
  return `${a.title}\n${a.symbol}${priceLine}${targetLine}\n\n${a.message}\n\n${SITE_URL}${a.actionPath}`
}

/** Send a single alert email. No-ops (returns skipped) if RESEND_API_KEY is unset. */
export async function sendAlertEmail(a: AlertEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }
  try {
    const { error } = await c.emails.send({
      from: FROM,
      to: a.to,
      subject: alertSubject(a),
      html: renderHtml(a),
      text: renderText(a),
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
}

function renderMoverRow(m: DigestMover): string {
  const up = m.changePercent >= 0
  const color = up ? "#34d399" : "#f87171"
  const arrow = up ? "▲" : "▼"
  const priceStr = m.price != null ? `${fmtPrice(m.price)}` : ""
  const nameStr = m.name ? `<span style="font-size:12px;color:#94a3b8;margin-left:6px">${m.name}</span>` : ""
  return `
    <tr>
      <td style="padding:8px 0;border-bottom:1px solid #1e293b">
        <span style="font-weight:700;color:#fff">${m.symbol}</span>${nameStr}
      </td>
      <td style="padding:8px 0;border-bottom:1px solid #1e293b;text-align:right">
        ${priceStr ? `<span style="color:#cbd5e1;margin-right:10px">${priceStr}</span>` : ""}
        <span style="font-weight:600;color:${color}">${arrow} ${fmtPercent(m.changePercent)}</span>
      </td>
    </tr>`
}

/** Convert the AI briefing (markdown-ish) to styled HTML for email. */
function renderBriefingHtml(briefing: string): string {
  const lines = briefing.split("\n").filter((l) => l.trim())
  const html: string[] = []
  let inList = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith("## ")) {
      if (inList) { html.push("</ul>"); inList = false }
      html.push(`<p style="font-size:12px;font-weight:700;color:#f59e0b;text-transform:uppercase;letter-spacing:.5px;margin:16px 0 6px">${trimmed.slice(3)}</p>`)
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      if (!inList) { html.push('<ul style="margin:0;padding:0;list-style:none">'); inList = true }
      html.push(`<li style="font-size:13px;color:#cbd5e1;line-height:1.6;margin:0 0 6px;padding-left:14px;position:relative"><span style="position:absolute;left:0;color:#64748b">•</span>${trimmed.slice(2)}</li>`)
    } else if (trimmed) {
      if (inList) { html.push("</ul>"); inList = false }
      html.push(`<p style="font-size:13px;color:#cbd5e1;line-height:1.6;margin:0 0 8px">${trimmed}</p>`)
    }
  }
  if (inList) html.push("</ul>")
  return html.join("\n")
}

function renderDigestHtml(d: DigestEmail): string {
  // Free tier: single "Top Movers" list + upgrade CTA.
  if (d.isFreeTier) {
    const remaining = Math.max(0, (d.totalHoldings ?? 0) - d.gainers.length)
    return `
    <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#0f172a;border-radius:16px;overflow:hidden">
      ${renderHeader()}
      <div style="padding:24px">
        <div style="display:inline-block;background:#05966922;color:#10b981;font-size:11px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;padding:4px 10px;border-radius:6px;margin-bottom:16px">Daily Digest</div>
        <span style="display:block;font-size:22px;font-weight:700;color:#fff;margin-bottom:4px">${d.date}</span>
        <span style="display:block;font-size:13px;color:#94a3b8;margin-bottom:24px">Your top ${d.gainers.length} portfolio movers today</span>
        ${d.marketBriefing ? `<div style="background:#1e293b;border-radius:8px;padding:16px;margin-bottom:20px"><p style="font-size:14px;font-weight:700;color:#fff;margin:0 0 10px">📰 Market Briefing</p>${renderBriefingHtml(d.marketBriefing)}</div>` : ""}
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px">
          <tr><td colspan="2" style="font-size:12px;font-weight:700;color:#f59e0b;text-transform:uppercase;letter-spacing:.5px;padding-bottom:4px">Biggest Movers</td></tr>
          ${d.gainers.map(renderMoverRow).join("")}
        </table>
        ${remaining > 0 ? `
        <a href="${SITE_URL}/settings" style="display:block;text-align:center;background:#f59e0b;color:#0f172a;text-decoration:none;padding:14px;border-radius:10px;font-size:14px;font-weight:700;margin-bottom:12px">
          You have ${remaining} more holdings — Upgrade to Premium →
        </a>` : ""}
        <a href="${SITE_URL}/analytics" style="display:block;text-align:center;background:#059669;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View Dashboard →</a>
      </div>
      <div style="padding:14px 24px;background:#0b1120;text-align:center">
        <a href="${SITE_URL}/settings" style="font-size:11px;color:#64748b;text-decoration:none">Manage email preferences</a>
      </div>
    </div>`
  }

  // Premium: full gainers/losers breakdown.
  const gainersHtml = d.gainers.length
    ? `<table style="width:100%;border-collapse:collapse;margin-bottom:20px">
         <tr><td colspan="2" style="font-size:12px;font-weight:700;color:#34d399;text-transform:uppercase;letter-spacing:.5px;padding-bottom:4px">Top Gainers</td></tr>
         ${d.gainers.map(renderMoverRow).join("")}
       </table>`
    : ""
  const losersHtml = d.losers.length
    ? `<table style="width:100%;border-collapse:collapse;margin-bottom:20px">
         <tr><td colspan="2" style="font-size:12px;font-weight:700;color:#f87171;text-transform:uppercase;letter-spacing:.5px;padding-bottom:4px">Top Losers</td></tr>
         ${d.losers.map(renderMoverRow).join("")}
       </table>`
    : ""

  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#0f172a;border-radius:16px;overflow:hidden">
    ${renderHeader()}
    <div style="padding:24px">
      <div style="display:inline-block;background:#05966922;color:#10b981;font-size:11px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;padding:4px 10px;border-radius:6px;margin-bottom:16px">Daily Digest</div>
      <span style="display:block;font-size:22px;font-weight:700;color:#fff;margin-bottom:4px">${d.date}</span>
      <span style="display:block;font-size:13px;color:#94a3b8;margin-bottom:24px">Your portfolio movers at market close</span>
      ${d.marketBriefing ? `<div style="background:#1e293b;border-radius:8px;padding:16px;margin-bottom:20px"><p style="font-size:14px;font-weight:700;color:#fff;margin:0 0 10px">📰 Market Briefing</p>${renderBriefingHtml(d.marketBriefing)}</div>` : ""}
      ${gainersHtml}
      ${losersHtml}
      ${d.bigMovers.length > 0
        ? `<p style="font-size:13px;color:#f59e0b;margin-bottom:20px">${d.bigMovers.length} position${d.bigMovers.length > 1 ? "s" : ""} moved <strong>more than 5%</strong> today</p>`
        : ""}
      <a href="${SITE_URL}/analytics" style="display:block;text-align:center;background:#059669;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View Dashboard →</a>
    </div>
    <div style="padding:14px 24px;background:#0b1120;text-align:center">
      <a href="${SITE_URL}/settings" style="font-size:11px;color:#64748b;text-decoration:none">Manage email preferences</a>
    </div>
  </div>`
}

function renderDigestText(d: DigestEmail): string {
  const lines: string[] = [`Daily Digest — ${d.date}`, ""]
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
      subject: `Daily Digest — ${d.date}`,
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
}

const SUPPORT_EMAIL = env.SUPPORT_EMAIL || "valtherosz@gmail.com"

/**
 * Send a support / Investor-activation request to the owner's inbox.
 * `replyTo` is set to the sender's address so replies land with the requester.
 */
export async function sendSupportEmail(s: SupportEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }
  try {
    const { error } = await c.emails.send({
      from: FROM,
      to: SUPPORT_EMAIL,
      replyTo: s.email,
      subject: `[Support] ${s.topic} — ${s.name}`,
      text: [
        `Topic: ${s.topic}`,
        s.cadence ? `Plan: Investor ${s.cadence}` : "",
        `Name: ${s.name}`,
        `Email: ${s.email}`,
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
