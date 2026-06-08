import { Resend } from "resend"

const RESEND_API_KEY = process.env.RESEND_API_KEY || ""
// Until you verify a custom domain in Resend, the only allowed sender is
// onboarding@resend.dev (and it can only deliver to your Resend account email).
const FROM = process.env.ALERT_EMAIL_FROM || "ValphaSignet Alerts <onboarding@resend.dev>"

let client: Resend | null = null

function getClient(): Resend | null {
  if (!RESEND_API_KEY) return null
  if (!client) client = new Resend(RESEND_API_KEY)
  return client
}

export function isEmailConfigured(): boolean {
  return !!RESEND_API_KEY
}

interface AlertEmail {
  to: string
  symbol: string
  title: string
  message: string
  severity: string
  actionPath: string
}

function renderHtml(a: AlertEmail): string {
  const color = a.severity === "critical" ? "#ef4444" : a.severity === "warning" ? "#f59e0b" : "#10b981"
  const url = `https://valphasignet.vercel.app${a.actionPath}`
  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111827">
    <div style="border-left:4px solid ${color};padding-left:16px;margin-bottom:20px">
      <p style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#6b7280;margin:0 0 4px">ValphaSignet Alert</p>
      <h1 style="font-size:20px;margin:0">${a.title}</h1>
    </div>
    <p style="font-size:15px;line-height:1.6;color:#374151;margin:0 0 24px">${a.message}</p>
    <a href="${url}" style="display:inline-block;background:#059669;color:#fff;text-decoration:none;padding:10px 20px;border-radius:8px;font-size:14px;font-weight:600">View ${a.symbol}</a>
    <p style="font-size:12px;color:#9ca3af;margin:28px 0 0">You're receiving this because you set up a price alert on ValphaSignet.</p>
  </div>`
}

/** Send a single alert email. No-ops (returns skipped) if RESEND_API_KEY is unset. */
export async function sendAlertEmail(a: AlertEmail): Promise<{ ok?: true; skipped?: true; error?: unknown }> {
  const c = getClient()
  if (!c) return { skipped: true }
  try {
    const { error } = await c.emails.send({
      from: FROM,
      to: a.to,
      subject: `${a.title}`,
      html: renderHtml(a),
      text: `${a.title}\n\n${a.message}\n\nhttps://valphasignet.vercel.app${a.actionPath}`,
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
