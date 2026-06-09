import { chromium } from "playwright"
const BASE = "https://valphasignet.vercel.app"
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" })
// Scroll through the page in steps to trigger whileInView animations
const height = await page.evaluate(() => document.body.scrollHeight)
for (let y = 0; y < height; y += 700) {
  await page.evaluate((y) => window.scrollTo(0, y), y)
  await page.waitForTimeout(400)
}
await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForTimeout(1500)
// Now check visibility of key sections by text
const sections = await page.evaluate(() => {
  const find = (txt) => {
    const el = Array.from(document.querySelectorAll("h2,h3,p,div")).find((e) => e.innerText?.trim().startsWith(txt))
    if (!el) return { txt, found: false }
    const cs = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    return { txt, found: true, opacity: cs.opacity, w: Math.round(r.width), h: Math.round(r.height) }
  }
  return [
    find("Portfolios tracked"),
    find("Everything you need"),
    find("How it works"),
    find("Live Prices"),
    find("Get started in under"),
  ]
})
console.log(JSON.stringify(sections, null, 2))
await page.screenshot({ path: "/tmp/ux/landing-scrolled-full.png", fullPage: true })
await browser.close()
