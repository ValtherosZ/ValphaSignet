import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/sec/facts")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        const structured = searchParams.get("structured") === "true"
        try {
          const sec = await import("@/lib/api/sec-edgar")
          const data = structured ? await sec.getCompanyFactsStructured(symbol) : await sec.getCompanyFacts(symbol)
          return Response.json(data)
        } catch {
          return Response.json(structured ? { symbol, facts: [] } : {})
        }
      },
    },
  },
})
