// Single source of truth for request cadence and quote-cache freshness.
// Tuned to balance request load: full speed while the US market is open, much
// slower when it's closed (prices are static), so off-hours polling doesn't burn
// provider budget or DB reads. See src/lib/market-hours.ts for the open/closed
// decision and the consumers (portfolio.ts, use-market-data.ts, cached-quotes.ts).

export const POLL = {
  quotesOpen: 30_000, // quote refetch while market is open
  quotesClosed: 300_000, // 5 min when closed (mixed/default)
  quotesStocksClosed: 1_800_000, // 30 min — stocks-only portfolio when closed (crypto keeps quotesOpen 24/7)
  quotesCrypto: 10_000, // crypto poll fallback — WS (Coinbase) is primary; this catches drops/unlisted pairs
  quotesFallback: 12_000, // market open but the live WS stream is down (degraded mode)
  portfolio: 60_000,
  indices: 60_000,
  news: 300_000, // 5 min — matches Finnhub cache
}

// Quote-cache freshness window (seconds). When the market is closed, served
// prices can be much older before we hit a provider again.
export const QUOTE_CACHE_TTL = { open: 90, closed: 600 }
