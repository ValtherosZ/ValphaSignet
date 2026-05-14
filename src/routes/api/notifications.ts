import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/notifications")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const { searchParams } = new URL(request.url)
        const unreadOnly = searchParams.get("unread") === "true"
        const { getUnreadNotifications, getAllNotifications } = await import("@/lib/db/alert-rules")
        const data = unreadOnly ? await getUnreadNotifications(20, userId) : await getAllNotifications(50, userId)
        return Response.json(data)
      },
      POST: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const body = await request.json()
        const { insertSmartNotification } = await import("@/lib/db/alert-rules")
        const notification = await insertSmartNotification({
          type: body.type || "smart",
          symbol: body.symbol?.toUpperCase() || "",
          title: body.title || body.message || "",
          message: body.message || "",
          aiAnalysis: body.ai_analysis || null,
          severity: body.severity || "info",
          action_url: body.action_url || null,
        }, userId)
        return Response.json(notification)
      },
      PUT: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const body = await request.json()
        if (body.markAllRead) {
          const { markAllNotificationsRead } = await import("@/lib/db/alert-rules")
          await markAllNotificationsRead(userId)
          return Response.json({ ok: true })
        }
        if (body.id) {
          const { markNotificationRead } = await import("@/lib/db/alert-rules")
          await markNotificationRead(body.id, userId)
          return Response.json({ ok: true })
        }
        return Response.json({ error: "id or markAllRead required" }, { status: 400 })
      },
    },
  },
})
