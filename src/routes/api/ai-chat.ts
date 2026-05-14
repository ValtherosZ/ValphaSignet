import { createFileRoute } from "@tanstack/react-router"
import { streamText } from "ai"
import { createGoogleGenerativeAI } from "@ai-sdk/google"

export const Route = createFileRoute("/api/ai-chat")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { getAuthUserId } = await import("@/lib/auth")
        const userId = await getAuthUserId(request)
        const body = await request.json()
        const { messages, portfolio } = body as {
          messages: { role: "user" | "assistant"; content: string }[]
          portfolio?: string
        }

        const apiKey = process.env.GEMINI_API_KEY
        if (!apiKey) {
          return Response.json({ error: "Gemini API key not configured" }, { status: 500 })
        }

        const google = createGoogleGenerativeAI({ apiKey })
        const model = google("gemini-2.5-flash-lite")

        const systemPrompt = `You are an expert portfolio analyst and trading assistant for ValphaSignet, a professional trading dashboard. You have access to the user's portfolio data.

PORTFOLIO DATA:
${portfolio || "No portfolio data available."}

RULES:
- Be specific with numbers and percentages
- Give actionable, practical advice
- No generic disclaimers like "this is not financial advice"
- Keep responses concise but thorough
- If asked about a specific stock the user holds, reference their position details
- Use markdown formatting for clarity (bold, lists, etc.)
- When analyzing risk, consider position sizing and concentration`

        try {
          const result = streamText({
            model,
            system: systemPrompt,
            messages,
            maxTokens: 1000,
            temperature: 0.4,
          })

          return result.toDataStreamResponse()
        } catch (err: any) {
          return Response.json({ error: err.message || "AI chat failed" }, { status: 500 })
        }
      },
    },
  },
})
