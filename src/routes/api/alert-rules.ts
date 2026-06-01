import { createFileRoute } from "@tanstack/react-router"
import { z } from "zod"

const createRuleSchema = z.object({
  name: z.string().min(1).max(200),
  type: z.string().min(1).max(50),
  symbol: z.string().min(1).max(20),
  condition: z.string().min(1).max(100),
  value: z.number(),
  severity: z.enum(["info", "warning", "critical"]).default("info"),
  enabled: z.boolean().default(true),
  strategy_id: z.string().nullable().optional(),
})

const updateRuleSchema = z.object({
  id: z.string().min(1),
  updates: z.record(z.unknown()),
})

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
        const raw = await request.json()
        const body = createRuleSchema.parse(raw)
        const { createAlertRule } = await import("@/lib/db/alert-rules")
        const rule = await createAlertRule(body, userId)
        return Response.json(rule)
      },
      PUT: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const raw = await request.json()
        const body = updateRuleSchema.parse(raw)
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
