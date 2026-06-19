import { createFileRoute } from "@tanstack/react-router"

// Temporary diagnostics endpoint: the _dashboard error boundary POSTs its
// stack here so we can read the exact crash source from `vercel logs` (the
// throw only reproduces in the authed client session, which we can't reach
// directly). Safe to delete once the crash is fixed.
export const Route = createFileRoute("/api/client-error")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = (await request.json()) as { message?: string; stack?: string; location?: string }
          console.error("[client-error]", JSON.stringify(body))
        } catch {
          /* ignore */
        }
        return new Response(null, { status: 204 })
      },
    },
  },
})
