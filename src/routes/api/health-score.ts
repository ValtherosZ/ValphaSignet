import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/health-score")({
  server: {
    handlers: {
      GET: async () => {
        const { getLatestFundamentals } = await import("@/lib/db/market-data")
        const { getMultiSparklines } = await import("@/lib/db/market-data")
        const { getActiveAssets } = await import("@/lib/db/assets")
        const { calculatePortfolioHealth } = await import("@/lib/indicators/health-score")

        const assets = await getActiveAssets()
        const symbols = assets.map((a) => a.symbol)

        const [fundamentalsMap, priceHistoriesMap] = await Promise.all([
          getLatestFundamentals(symbols),
          getMultiSparklines(symbols, 72),
        ])

        const health = calculatePortfolioHealth(fundamentalsMap, priceHistoriesMap)
        return Response.json(health)
      },
    },
  },
})
