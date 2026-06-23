export const queryKeys = {
  portfolio: {
    all: ["portfolio"] as const,
    assets: () => [...queryKeys.portfolio.all, "assets"] as const,
    positions: () => [...queryKeys.portfolio.all, "positions"] as const,
    strategies: () => [...queryKeys.portfolio.all, "strategies"] as const,
    wallet: () => [...queryKeys.portfolio.all, "wallet"] as const,
    closedTrades: () => [...queryKeys.portfolio.all, "closed-trades"] as const,
    balanceEntries: () => [...queryKeys.portfolio.all, "balance-entries"] as const,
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
  stock: {
    all: ["stock"] as const,
    profile: (symbol: string) => [...queryKeys.stock.all, symbol, "profile"] as const,
    fundamentals: (symbol: string) => [...queryKeys.stock.all, symbol, "fundamentals"] as const,
    priceHistory: (symbol: string) => [...queryKeys.stock.all, symbol, "price-history"] as const,
    insiderTrades: (symbol: string) => [...queryKeys.stock.all, symbol, "insider-trades"] as const,
    dcf: (symbol: string) => [...queryKeys.stock.all, symbol, "dcf"] as const,
    secFilings: (symbol: string) => [...queryKeys.stock.all, symbol, "sec-filings"] as const,
    secFacts: (symbol: string) => [...queryKeys.stock.all, symbol, "sec-facts"] as const,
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
}
