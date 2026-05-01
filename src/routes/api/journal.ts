import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/journal")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const tradeId = searchParams.get("trade_id")
        const { getJournalEntries, getJournalByTrade } = await import("@/lib/db/trade-journal")
        if (tradeId) {
          const entry = await getJournalByTrade(tradeId).catch(() => null)
          return Response.json(entry)
        }
        const entries = await getJournalEntries().catch(() => [])
        return Response.json(entries)
      },
      POST: async ({ request }) => {
        const body = await request.json()
        const { createJournalEntry } = await import("@/lib/db/trade-journal")
        const entry = await createJournalEntry(body)
        return Response.json(entry)
      },
      PUT: async ({ request }) => {
        const body = await request.json()
        const { updateJournalEntry } = await import("@/lib/db/trade-journal")
        const entry = await updateJournalEntry(body.id, body.updates)
        return Response.json(entry)
      },
      DELETE: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const id = searchParams.get("id")
        if (!id) return Response.json({ error: "id required" }, { status: 400 })
        const { deleteJournalEntry } = await import("@/lib/db/trade-journal")
        await deleteJournalEntry(id)
        return Response.json({ ok: true })
      },
    },
  },
})
