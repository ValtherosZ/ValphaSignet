import { chromium } from "playwright"

const BASE = "https://valphasignet.vercel.app"
const OUT = "/tmp/ux"
import { mkdirSync } from "fs"
mkdirSync(OUT, { recursive: true })

const results = []

async function testPage(browser, { path, name, viewport, waitFor }) {
  const ctx = await browser.newContext({ viewport })
  const page = await ctx.newPage()
  const consoleErrors = []
  const pageErrors = []
  const failedReq = []

  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200))
  })
  page.on("pageerror", (e) => pageErrors.push(String(e).slice(0, 200)))
  page.on("response", (r) => {
    const s = r.status()
    if (s >= 400) failedReq.push(`${s} ${r.url().slice(0, 90)}`)
  })

  let status = null
  let finalUrl = null
  let err = null
  try {
    const resp = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 30000 })
    status = resp?.status()
    await page.waitForTimeout(waitFor || 3500)
    finalUrl = page.url()
  } catch (e) {
    err = String(e).slice(0, 150)
  }

  // basic content probes
  const probe = await page.evaluate(() => {
    const txt = document.body?.innerText || ""
    return {
      title: document.title,
      bodyLen: txt.length,
      h1: Array.from(document.querySelectorAll("h1")).map((e) => e.innerText.trim()).slice(0, 3),
      buttons: Array.from(document.querySelectorAll("button, a[href]")).filter(e => e.innerText.trim()).map((e) => e.innerText.trim()).slice(0, 25),
      inputs: Array.from(document.querySelectorAll("input")).map((e) => ({ type: e.type, name: e.name, placeholder: e.placeholder, hasLabel: !!(e.labels?.length || e.getAttribute("aria-label")) })),
      imgsNoAlt: Array.from(document.querySelectorAll("img")).filter((e) => !e.alt).length,
    }
  }).catch(() => ({}))

  const shot = `${OUT}/${name}.png`
  await page.screenshot({ path: shot, fullPage: viewport.width > 500 }).catch(() => {})

  results.push({ name, path, viewport: `${viewport.width}x${viewport.height}`, status, finalUrl, err, consoleErrors, pageErrors, failedReq, probe, shot })
  await ctx.close()
}

const browser = await chromium.launch()
const desktop = { width: 1280, height: 900 }
const mobile = { width: 375, height: 812 }

await testPage(browser, { path: "/", name: "landing-desktop", viewport: desktop, waitFor: 5000 })
await testPage(browser, { path: "/", name: "landing-mobile", viewport: mobile, waitFor: 5000 })
await testPage(browser, { path: "/login", name: "login", viewport: desktop })
await testPage(browser, { path: "/signup", name: "signup", viewport: desktop })
await testPage(browser, { path: "/dashboard", name: "dashboard-protected", viewport: desktop })
await testPage(browser, { path: "/wallet", name: "wallet-protected", viewport: desktop })

await browser.close()

console.log(JSON.stringify(results, null, 2))
