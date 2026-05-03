import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/assets")({
  server: {
    handlers: {
      GET: async () => {
        const { getActiveAssets, getClosedTrades, getStrategies, getWalletSettings, initWallet } = await import("@/lib/db/assets")
        let wallet = await getWalletSettings()
        if (!wallet) wallet = await initWallet()
        const [positions, closedTrades, strategies] = await Promise.all([
          getActiveAssets().catch(() => []),
          getClosedTrades().catch(() => []),
          getStrategies().catch(() => []),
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

        if (body.action === "recalculateCash") {
          const { getActiveAssets, getClosedTrades, getWalletSettings, updateCashBalance } = await import("@/lib/db/assets")
          let wallet = await getWalletSettings()
          if (!wallet) {
            const { initWallet } = await import("@/lib/db/assets")
            wallet = await initWallet()
          }
          const activeAssets = await getActiveAssets()
          const closed = await getClosedTrades()
          const totalInvested = activeAssets.reduce((sum, a) => sum + a.average_cost * a.quantity, 0)
          const totalReturned = closed.reduce((sum, t) => sum + t.exit_price * t.quantity, 0)
          const totalSpent = closed.reduce((sum, t) => sum + t.entry_price * t.quantity, 0) + totalInvested
          const realizedPnl = closed.reduce((sum, t) => sum + t.pnl, 0)
          const correctCash = 50000 - totalInvested + realizedPnl
          const { supabase } = await import("@/lib/db/supabase-client")
          await supabase.from("wallet_settings").update({ cash_balance: correctCash }).eq("id", wallet!.id)
          return Response.json({ previous: wallet!.cash_balance, corrected: correctCash })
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
