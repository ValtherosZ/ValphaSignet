import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/watchlist")({
  server: {
    handlers: {
      GET: async () => {
        const { getWatchlist } = await import("@/lib/db/watchlist")
        const items = await getWatchlist().catch(() => [])
        return Response.json(items)
      },
      POST: async ({ request }) => {
        const body = await request.json()
        const { addToWatchlist } = await import("@/lib/db/watchlist")
        const item = await addToWatchlist(body)
        return Response.json(item)
      },
      DELETE: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const id = searchParams.get("id")
        if (!id) return Response.json({ error: "id required" }, { status: 400 })
        const { removeFromWatchlist } = await import("@/lib/db/watchlist")
        await removeFromWatchlist(id)
        return Response.json({ ok: true })
      },
      PUT: async ({ request }) => {
        const body = await request.json()
        const { updateWatchlistNotes } = await import("@/lib/db/watchlist")
        await updateWatchlistNotes(body.id, body.notes)
        return Response.json({ ok: true })
      },
    },
  },
})
