export const queryKeys = {
  portfolio: {
    all: ["portfolio"] as const,
    assets: () => [...queryKeys.portfolio.all, "assets"] as const,
    positions: () => [...queryKeys.portfolio.all, "positions"] as const,
    strategies: () => [...queryKeys.portfolio.all, "strategies"] as const,
    wallet: () => [...queryKeys.portfolio.all, "wallet"] as const,
    closedTrades: () => [...queryKeys.portfolio.all, "closed-trades"] as const,
    balanceEntries: () => [...queryKeys.portfolio.all, "balance-entries"] as const,
    /** Minimal-column full history (closed_at/pnl/symbol + date/type/amount) for the equity curve. */
    equity: () => [...queryKeys.portfolio.all, "equity"] as const,
  },
  quotes: {
    all: ["quotes"] as const,
    bySymbols: (symbols: string[]) => [...queryKeys.quotes.all, symbols] as const,
    bySymbol: (symbol: string) => [...queryKeys.quotes.all, symbol] as const,
  },
  market: {
    all: ["market"] as const,
    indices: () => [...queryKeys.market.all, "indices"] as const,
    sectors: () => [...queryKeys.market.all, "sectors"] as const,
    movers: () => [...queryKeys.market.all, "movers"] as const,
  },
  alerts: {
    all: ["alerts"] as const,
    rules: () => [...queryKeys.alerts.all, "rules"] as const,
  },
  notifications: {
    all: ["notifications"] as const,
    unread: () => [...queryKeys.notifications.all, "unread"] as const,
    allItems: () => [...queryKeys.notifications.all, "all"] as const,
  },
  indicators: {
    all: ["indicators"] as const,
    rsi: (symbol: string, period: number) => [...queryKeys.indicators.all, symbol, period, "rsi"] as const,
  },
  healthScore: {
    all: ["health-score"] as const,
    portfolio: () => [...queryKeys.healthScore.all, "portfolio"] as const,
  },
  news: {
    all: ["news"] as const,
    market: (limit: number) => [...queryKeys.news.all, "market", limit] as const,
    symbol: (symbol: string) => [...queryKeys.news.all, symbol] as const,
    filings: (symbol: string, form?: string) => [...queryKeys.news.all, symbol, "filings", form ?? "all"] as const,
  },
  recommendations: {
    all: ["recommendations"] as const,
    bySymbol: (symbol: string) => [...queryKeys.recommendations.all, symbol] as const,
  },
  watchlist: {
    all: ["watchlist"] as const,
  },
  calendar: {
    all: ["calendar"] as const,
    earnings: (from: string, to: string) => [...queryKeys.calendar.all, "earnings", from, to] as const,
    economic: () => [...queryKeys.calendar.all, "economic"] as const,
  },
  analytics: {
    all: ["analytics"] as const,
    /** Per-symbol benchmark (SPY) price history, keyed by symbol + lookback hours. */
    benchmark: (symbol: string, hours: number) =>
      [...queryKeys.analytics.all, "benchmark", symbol, hours] as const,
  },
  preferences: {
    all: ["preferences"] as const,
    notifications: () => [...queryKeys.preferences.all, "notifications"] as const,
  },
  subscription: {
    all: ["subscription"] as const,
    status: () => [...queryKeys.subscription.all, "status"] as const,
  },
}
