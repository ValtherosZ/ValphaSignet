import { Resend } from "resend"

const RESEND_API_KEY = process.env.RESEND_API_KEY || ""
// Until you verify a custom domain in Resend, the only allowed sender is
// onboarding@resend.dev (and it can only deliver to your Resend account email).
const FROM = process.env.ALERT_EMAIL_FROM || "ValphaSignet Alerts <onboarding@resend.dev>"
// Public site origin — used for absolute links and the logo in emails (email
// clients can't load relative URLs).
const SITE_URL = (process.env.PUBLIC_SITE_URL || "https://valphasignet.vercel.app").replace(/\/$/, "")

type Severity = "info" | "warning" | "critical" | "danger"

let client: Resend | null = null

function getClient(): Resend | null {
  if (!RESEND_API_KEY) return null
  if (!client) client = new Resend(RESEND_API_KEY)
  return client
}

export function isEmailConfigured(): boolean {
  return !!RESEND_API_KEY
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
}

const SEVERITY_COLOR: Record<Severity, string> = {
  info: "#10b981",
  warning: "#f59e0b",
  critical: "#94a3b8",
  danger: "#94a3b8",
}

function severityColor(severity: string): string {
  return SEVERITY_COLOR[severity as Severity] ?? SEVERITY_COLOR.info
}

function fmtPrice(n: number): string {
  return `$${n.toFixed(2)}`
}

function fmtPercent(n: number): string {
  return `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`
}

/** Brand header: square logo + wordmark, matching the web app navbar/sidebar. */
function renderHeader(): string {
  return `
    <div style="padding:20px 24px;border-bottom:1px solid #1e293b">
      <table cellpadding="0" cellspacing="0"><tr>
        <td><img src="${SITE_URL}/logo.png" alt="" width="36" height="36" style="width:36px;height:36px;border-radius:9px;object-fit:cover;display:block"></td>
        <td style="padding-left:10px"><span style="font-size:17px;font-weight:700;color:#fff;vertical-align:middle">ValphaSignet</span></td>
      </tr></table>
    </div>`
}

/** Optional price block — only shown when a live price is available. */
function renderPrice(a: AlertEmail): string {
  if (a.price == null) return ""
  const up = (a.changePercent ?? 0) >= 0
  const changeHtml =
    a.changePercent == null
      ? ""
      : `<span style="display:block;font-size:14px;font-weight:600;color:${up ? "#34d399" : "#f87171"}">${up ? "▲" : "▼"} ${fmtPercent(a.changePercent)} today</span>`
  return `
    <div style="text-align:right">
      <span style="display:block;font-size:24px;font-weight:800;color:#fff">${fmtPrice(a.price)}</span>
      ${changeHtml}
    </div>`
}

function renderHtml(a: AlertEmail): string {
  const color = severityColor(a.severity)
  const url = `${SITE_URL}${a.actionPath}`
  const subtitle = [a.companyName, a.sector].filter(Boolean).join(" · ")

  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;background:#0f172a;border-radius:16px;overflow:hidden">
    ${renderHeader()}
    <div style="padding:24px">
      <div style="display:inline-block;background:${color}22;color:${color};font-size:11px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;padding:4px 10px;border-radius:6px;margin-bottom:16px">${a.title}</div>
      <table style="width:100%;border-collapse:collapse"><tr>
        <td style="vertical-align:top">
          <span style="display:block;font-size:20px;font-weight:700;color:#fff">${a.symbol}</span>
          ${subtitle ? `<span style="display:block;font-size:12px;color:#94a3b8;margin-top:2px">${subtitle}</span>` : ""}
        </td>
        <td style="vertical-align:top">${renderPrice(a)}</td>
      </tr></table>
      <p style="font-size:14px;line-height:1.6;color:#cbd5e1;margin:18px 0 24px">${a.message}</p>
      <a href="${url}" style="display:block;text-align:center;background:#059669;color:#fff;text-decoration:none;padding:12px;border-radius:10px;font-size:15px;font-weight:600">View ${a.symbol} →</a>
    </div>
    <div style="padding:14px 24px;background:#0b1120;text-align:center">
      <span style="font-size:11px;color:#64748b">ValphaSignet · You set up an alert for this stock</span>
    </div>
  </div>`
}

function renderText(a: AlertEmail): string {
  const priceLine = a.price != null
    ? `\n${fmtPrice(a.price)}${a.changePercent != null ? ` (${fmtPercent(a.changePercent)} today)` : ""}`
    : ""
  return `${a.title}\n${a.symbol}${priceLine}\n\n${a.message}\n\n${SITE_URL}${a.actionPath}`
}

/** Send a single alert email. No-ops (returns skipped) if RESEND_API_KEY is unset. */
export async function sendAlertEmail(a: AlertEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }
  try {
    const { error } = await c.emails.send({
      from: FROM,
      to: a.to,
      subject: a.title,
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
