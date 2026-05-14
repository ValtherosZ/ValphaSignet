import { createServerFn } from "@tanstack/react-start"
import { getAuthUserId } from "@/lib/auth"

export const fetchPortfolioAssets = createServerFn({ method: "GET" }).handler(
  // @ts-expect-error
  async ({ request }: { request: Request }) => {
    const userId = await getAuthUserId(request)
    const { getActiveAssets, getClosedTrades, getStrategies, getWalletSettings, initWallet } = await import("@/lib/db/assets")

    let wallet = await getWalletSettings(userId)
    if (!wallet) wallet = await initWallet(50000, userId)

    const [positions, closedTrades, strategies] = await Promise.all([
      getActiveAssets(userId).catch(() => []),
      getClosedTrades(50, userId).catch(() => []),
      getStrategies(userId).catch(() => []),
    ])

    return { positions, closedTrades, strategies, cash: wallet?.cash_balance ?? 50000 }
  },
)

export const fetchQuotes = createServerFn({ method: "GET" }).handler(
  // @ts-expect-error
  async ({ request }: { request: Request }) => {
    const { searchParams } = new URL(request.url)
    const symbols = searchParams.get("symbols")?.split(",").filter(Boolean) || []
    if (symbols.length === 0) return {}

    const FINNHUB_KEY = process.env.FINNHUB_API_KEY || "demo"
    if (FINNHUB_KEY === "demo") return {}

    const results: Record<string, any> = {}
    await Promise.allSettled(
      symbols.map(async (symbol) => {
        try {
          const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${FINNHUB_KEY}`)
          if (res.ok) {
            const d = await res.json()
            if (d.c) {
              results[symbol] = {
                symbol,
                price: d.c,
                change: d.d,
                changePercent: d.dp,
                high: d.h,
                low: d.l,
                open: d.o,
                previousClose: d.pc,
              }
            }
          }
        } catch {}
      }),
    )
    return results
  },
)

export const fetchBalanceEntries = createServerFn({ method: "GET" }).handler(
  // @ts-expect-error
  async ({ request }: { request: Request }) => {
    const userId = await getAuthUserId(request)
    const { getBalanceEntries } = await import("@/lib/db/account-balances")
    const entries = await getBalanceEntries(100, userId)
    return entries
  },
)

export const fetchAlertRules = createServerFn({ method: "GET" }).handler(
  // @ts-expect-error
  async ({ request }: { request: Request }) => {
    const userId = await getAuthUserId(request)
    const { getAllAlertRules } = await import("@/lib/db/alert-rules")
    return getAllAlertRules(userId)
  },
)

export const fetchNotifications = createServerFn({ method: "GET" }).handler(
  // @ts-expect-error
  async ({ request }: { request: Request }) => {
    const { searchParams } = new URL(request.url)
    const unreadOnly = searchParams.get("unread") === "true"
    const userId = await getAuthUserId(request)
    const { getUnreadNotifications, getAllNotifications } = await import("@/lib/db/alert-rules")
    return unreadOnly ? getUnreadNotifications(20, userId) : getAllNotifications(50, userId)
  },
)
