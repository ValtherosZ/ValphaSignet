import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

const insertNotificationSchema = z.object({
  type: z.string().max(50).default("smart"),
  symbol: z.string().max(20).default(""),
  title: z.string().max(500).default(""),
  message: z.string().max(2000).default(""),
  ai_analysis: z.string().max(5000).nullable().optional(),
  severity: z.enum(["info", "warning", "critical"]).default("info"),
  action_url: z.string().max(500).nullable().optional(),
})

const updateNotificationSchema = z.object({
  id: z.string().optional(),
  markAllRead: z.boolean().optional(),
})

export const Route = createFileRoute("/api/notifications")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 })
        const { searchParams } = new URL(request.url)
        const unreadOnly = searchParams.get("unread") === "true"
        const { getUnreadNotifications, getAllNotifications } = await import("@/lib/db/alert-rules")
        const data = unreadOnly ? await getUnreadNotifications(20, userId) : await getAllNotifications(50, userId)
        return Response.json(data)
      },
      POST: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 })
        const raw = await request.json()
        const body = insertNotificationSchema.parse(raw)
        const { insertSmartNotification } = await import("@/lib/db/alert-rules")
        const notification = await insertSmartNotification({
          type: body.type,
          symbol: body.symbol.toUpperCase(),
          title: body.title,
          message: body.message,
          aiAnalysis: body.ai_analysis || null,
          severity: body.severity,
          action_url: body.action_url || null,
        }, userId)
        return Response.json(notification)
      },
      PUT: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        if (!userId) return Response.json({ error: "unauthorized" }, { status: 401 })
        const raw = await request.json()
        const body = updateNotificationSchema.parse(raw)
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
