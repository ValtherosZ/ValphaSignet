import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/assets")({
  server: {
    handlers: {
      GET: async () => {
        const { getActiveAssets, getClosedTrades, getStrategies, getWalletSettings } = await import("@/lib/db/assets")
        const [positions, closedTrades, strategies, wallet] = await Promise.all([
          getActiveAssets().catch(() => []),
          getClosedTrades().catch(() => []),
          getStrategies().catch(() => []),
          getWalletSettings().catch(() => null),
        ])
        return Response.json({
          positions,
          closedTrades,
          strategies,
          cash: wallet?.cash_balance ?? 50000,
        })
      },
      POST: async ({ request }) => {
        const body = await request.json()

        if (body.action === "close") {
          const { closeAsset } = await import("@/lib/db/assets")
          const trade = await closeAsset(body.id, body.exitPrice)
          return Response.json(trade)
        }

        if (body.action === "update") {
          const { updateAsset } = await import("@/lib/db/assets")
          const updated = await updateAsset(body.id, body.updates)
          return Response.json(updated)
        }

        if (body.action === "createStrategy") {
          const { addStrategy } = await import("@/lib/db/assets")
          const strategy = await addStrategy({ name: body.name, description: body.description, color: body.color })
          return Response.json(strategy)
        }

        const { addAsset, updateCashBalance } = await import("@/lib/db/assets")
        const cost = body.average_cost * body.quantity
        await updateCashBalance(-cost)
        const asset = await addAsset(body)
        return Response.json(asset)
      },
    },
  },
})
