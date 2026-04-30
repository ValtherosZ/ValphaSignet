import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/quotes')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { searchParams } = new URL(request.url)
        const symbols = searchParams.get('symbols')?.split(',').filter(Boolean) || []

        const FINNHUB_KEY = process.env.FINNHUB_API_KEY || 'demo'

        if (FINNHUB_KEY === 'demo' || symbols.length === 0) {
          return Response.json({})
        }

        const results: Record<string, any> = {}

        await Promise.allSettled(
          symbols.map(async (symbol) => {
            try {
              const res = await fetch(
                `https://finnhub.io/api/v1/quote?symbol=${symbol}&token=${FINNHUB_KEY}`,
              )
              if (res.ok) {
                const d = await res.json()
                if (d.c) {
                  results[symbol] = {
                    symbol,
                    price: d.c,
                    change: d.d,
                    changePercent: d.dp,
                    high: d.h,
                    low: d.l,
                    open: d.o,
                    previousClose: d.pc,
                  }
                }
              }
            } catch {}
          }),
        )

        return Response.json(results)
      },
    },
  },
})
