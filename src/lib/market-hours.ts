// US equity market-hours helper. Pure date math via Intl (no DOM), so it's safe
// to call on both client and server. Handles EST/EDT automatically. Covers
// weekends + regular session hours only — US market holidays are not yet modeled
// (acceptable: a holiday just means we poll at the open cadence on a closed day).
//
// Crypto is EXCLUDED from market gating: pairs like `BTC-USD` trade 24/7, so
// consumers (quotes polling) check hasCryptoSymbols() to keep refreshing
// around the clock. Mirrors gateway/src/market-hours.ts isCryptoSymbol().

export function isMarketOpen(at: Date = new Date()): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ""

  const wd = get("weekday")
  if (wd === "Sat" || wd === "Sun") return false

  let hour = parseInt(get("hour"), 10)
  if (hour === 24) hour = 0 // some runtimes emit "24" for midnight
  const minute = parseInt(get("minute"), 10)
  const mins = hour * 60 + minute

  return mins >= 9 * 60 + 30 && mins < 16 * 60 // 09:30 ≤ t < 16:00 ET
}

/** Yahoo-style crypto pair (`BTC-USD`, `ETH-USDC`…) — trades 24/7. */
export function isCryptoSymbol(symbol: string): boolean {
  return /^[A-Z0-9]+-(USD|USDT|USDC|PERP)$/.test(symbol.toUpperCase())
}

/** True when the set contains at least one crypto pair (24/7 market). */
export function hasCryptoSymbols(symbols: readonly string[]): boolean {
  return symbols.some(isCryptoSymbol)
}
