import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

const VALID_ACTIONS = new Set([
  "close", "update", "createStrategy", "updateStrategy", "deleteStrategy",
  "adjustCash", "setCash", "deleteTrade", "recalculateCash", "logBalance", "deleteBalanceEntry",
])

export const Route = createFileRoute("/api/assets")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 })
        const url = new URL(request.url)
        if (url.searchParams.get("section") === "balances") {
          const { getBalanceEntries } = await import("@/lib/db/account-balances")
          const entries = await getBalanceEntries(100, userId)
          return Response.json({ entries })
        }
        const { getActiveAssets, getClosedTrades, getStrategies, getWalletSettings, initWallet } = await import("@/lib/db/assets")
        let wallet = await getWalletSettings(userId)
        if (!wallet) wallet = await initWallet(0, userId)
        const [positions, closedTrades, strategies] = await Promise.all([
          getActiveAssets(userId).catch(() => []),
          getClosedTrades(50, userId).catch(() => []),
          getStrategies(userId).catch(() => []),
        ])
        return Response.json({
          positions,
          closedTrades,
          strategies,
          cash: wallet?.cash_balance ?? 0,
        })
      },
      POST: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const body = await request.json()

        if (body.action && !VALID_ACTIONS.has(body.action)) {
          return Response.json({ error: "Invalid action" }, { status: 400 })
        }

        if (body.action === "close") {
          try {
            const { closeAsset } = await import("@/lib/db/assets")
            const trade = await closeAsset(body.id, body.exitPrice, userId)
            return Response.json(trade)
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to close position" }, { status: 500 })
          }
        }

        if (body.action === "update") {
          try {
            const { updateAsset } = await import("@/lib/db/assets")
            const updated = await updateAsset(body.id, body.updates, userId)
            return Response.json(updated)
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to update position" }, { status: 500 })
          }
        }

        if (body.action === "createStrategy") {
          try {
            const { addStrategy } = await import("@/lib/db/assets")
            const strategy = await addStrategy({ name: body.name, description: body.description, color: body.color }, userId)
            return Response.json(strategy)
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to create strategy" }, { status: 500 })
          }
        }

        if (body.action === "updateStrategy") {
          try {
            const { updateStrategy } = await import("@/lib/db/assets")
            const strategy = await updateStrategy(body.id, body.updates, userId)
            return Response.json(strategy)
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to update strategy" }, { status: 500 })
          }
        }

        if (body.action === "deleteStrategy") {
          try {
            const { deleteStrategy } = await import("@/lib/db/assets")
            await deleteStrategy(body.id, userId)
            return Response.json({ success: true })
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to delete strategy" }, { status: 500 })
          }
        }

        if (body.action === "adjustCash") {
          try {
            const { updateCashBalance } = await import("@/lib/db/assets")
            await updateCashBalance(body.delta, userId)
            return Response.json({ success: true })
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to adjust cash" }, { status: 500 })
          }
        }

        if (body.action === "setCash") {
          try {
            const { getWalletSettings, initWallet } = await import("@/lib/db/assets")
            let wallet = await getWalletSettings(userId)
            if (!wallet) wallet = await initWallet(0, userId)
            if (!wallet) return Response.json({ error: "No wallet" }, { status: 500 })
            const { supabaseAdmin } = await import("@/lib/db/supabase-client")
            const { error } = await supabaseAdmin.from("wallet_settings").update({ cash_balance: body.amount }).eq("id", wallet.id).eq("user_id", userId)
            if (error) throw error
            return Response.json({ success: true, cash: body.amount })
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to set cash" }, { status: 500 })
          }
        }

        if (body.action === "deleteTrade") {
          try {
            const { deleteClosedTrade } = await import("@/lib/db/assets")
            await deleteClosedTrade(body.id, userId)
            return Response.json({ success: true })
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to delete trade" }, { status: 500 })
          }
        }

        if (body.action === "recalculateCash") {
          try {
            const { getActiveAssets, getClosedTrades, getWalletSettings } = await import("@/lib/db/assets")
            let wallet = await getWalletSettings(userId)
            if (!wallet) {
              const { initWallet } = await import("@/lib/db/assets")
              wallet = await initWallet(0, userId)
            }
            const activeAssets = await getActiveAssets(userId)
            const closed = await getClosedTrades(50, userId)
            const totalInvested = activeAssets.reduce((sum, a) => sum + a.average_cost * a.quantity, 0)
            const realizedPnl = closed.reduce((sum, t) => sum + t.pnl, 0)
            const correctCash = Math.max(0, -totalInvested + realizedPnl)
            const { supabaseAdmin } = await import("@/lib/db/supabase-client")
            await supabaseAdmin.from("wallet_settings").update({ cash_balance: correctCash }).eq("id", wallet!.id).eq("user_id", userId)
            return Response.json({ previous: wallet!.cash_balance, corrected: correctCash })
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to recalculate" }, { status: 500 })
          }
        }

        if (body.action === "logBalance") {
          try {
            const { addBalanceEntry } = await import("@/lib/db/account-balances")
            const entry = await addBalanceEntry(body.entry, userId)
            return Response.json(entry)
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to log balance" }, { status: 500 })
          }
        }

        if (body.action === "deleteBalanceEntry") {
          try {
            const { deleteBalanceEntry } = await import("@/lib/db/account-balances")
            await deleteBalanceEntry(body.id, userId)
            return Response.json({ success: true })
          } catch (err: any) {
            return Response.json({ error: err.message || "Failed to delete entry" }, { status: 500 })
          }
        }

        try {
          const { addOrMergeAsset, updateCashBalance } = await import("@/lib/db/assets")
          const cost = body.average_cost * body.quantity
          await addOrMergeAsset(body, userId)
          await updateCashBalance(-cost, userId)
          return Response.json({ ok: true })
        } catch (err: any) {
          return Response.json({ error: err.message || "Failed to open position" }, { status: 500 })
        }
      },
    },
  },
})
