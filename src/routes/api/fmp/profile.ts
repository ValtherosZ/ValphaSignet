import { createFileRoute } from "@tanstack/react-router"

export const Route = createFileRoute("/api/fmp/profile")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbol = searchParams.get("symbol") || "AAPL"
        const { getCompanyProfile, getCompanyRating } = await import("@/lib/api/fmp")
        const [profile, rating] = await Promise.allSettled([getCompanyProfile(symbol), getCompanyRating(symbol)])
        return Response.json({
          profile: profile.status === "fulfilled" ? profile.value : null,
          rating: rating.status === "fulfilled" ? rating.value : null,
        })
      },
    },
  },
})
