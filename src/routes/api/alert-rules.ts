import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/alert-rules")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const { getAllAlertRules } = await import("@/lib/db/alert-rules")
        const rules = await getAllAlertRules(userId)
        return Response.json(rules)
      },
      POST: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const body = await request.json()
        const { createAlertRule } = await import("@/lib/db/alert-rules")
        const rule = await createAlertRule(body, userId)
        return Response.json(rule)
      },
      PUT: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const body = await request.json()
        const { updateAlertRule } = await import("@/lib/db/alert-rules")
        const rule = await updateAlertRule(body.id, body.updates, userId)
        return Response.json(rule)
      },
      DELETE: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const { searchParams } = new URL(request.url)
        const id = searchParams.get("id")
        if (!id) return Response.json({ error: "id required" }, { status: 400 })
        const { deleteAlertRule } = await import("@/lib/db/alert-rules")
        await deleteAlertRule(id, userId)
        return Response.json({ ok: true })
      },
    },
  },
})
