# Breach Response Runbook — ValphaSignet

> PDPA s.37(4): notify the PDPC within **72 hours** of becoming aware of a personal
> data breach; notify affected data subjects without delay when the breach is
> likely to result in a high risk to them.

## Contacts

| Role | Contact |
|---|---|
| Data controller (owner) | Owner's direct channel (phone/messaging) — fill in |
| Privacy contact | privacy@valphasignet.xyz (or /support channel) |
| PDPC notification | https://www.pdpc.or.th — breach notification form |
| Providers' status/incident pages | status.clerk.com · status.supabase.com · status.vercel.com · status.cloudflare.com · status stripe.com |

## Timeline (target)

- **T+0** — Detection: observability logs (`wrangler tail`, Vercel logs), provider incident email, user report via support.
- **T+1h** — Triage. Answer: What happened? Which stores? Whose data? How many users?
- **T+4h** — Contain: revoke keys (`./scripts/rotate-secret.sh NAME`), lock RLS, disable the leaking endpoint, invalidate Clerk sessions if auth compromise.
- **T+24h** — Assess severity:
  - **High risk** (financial data exposed at scale, credentials, email+identity leak): notify PDPC **and** draft user notice.
  - **Low risk** (transient log exposure of a few user ids, no financial detail): PDPC notification + internal record; user notice optional.
- **T+72h max** — Submit PDPC notification (form on pdpc.or.th). Required content:
  1. Nature of the breach (categories + approximate number of data subjects/records)
  2. Likely consequences
  3. Measures taken/proposed, including containment
  4. Controller contact
- **Without delay** (high risk) — Email affected users (Resend batch), TH+EN template below. Publish a notice on /support if platform-wide.
- **T+7d** — Post-mortem: timeline doc appended below, fix shipped, `data-inventory.md` updated if flows changed.

## Severity examples specific to this app

| Scenario | Risk | User notice? |
|---|---|---|
| Anon-key leak + RLS bypass → portfolio read | High | Yes |
| Logs shipped userId/LINE id in clear text to observability | Low-Medium | Usually no; fix scrubbing |
| Resend API key leak → attacker sends emails to opted-in users | Medium | Yes (phishing risk) |
| Clerk account takeover via misconfigured allowed_origins | High | Yes |
| Market-data cache leak (D1/KV) | None (no personal data) | No |

## User notice template (TH)

> เราตรวจพบเหตุการณ์ด้านความปลอดภัยที่อาจกระทบข้อมูลของคุณ ณ วันที่ {DATE}
> ข้อมูลที่อาจได้รับผลกระทบ: {CATEGORIES}. เราดำเนินมาตรการ {MEASURES} แล้ว
> หากมีข้อสงสัยติดต่อ privacy@valphasignet.xyz — ValphaSignet

## User notice template (EN)

> On {DATE} we identified a security incident that may have affected your data.
> Potentially affected data: {CATEGORIES}. We have taken the following measures:
> {MEASURES}. Questions: privacy@valphasignet.xyz — ValphaSignet.

## Incident log (append after each event)

| Date | Summary | Severity | Notified PDPC? | Notified users? | Fix |
|---|---|---|---|---|---|
| — | — | — | — | — | — |
