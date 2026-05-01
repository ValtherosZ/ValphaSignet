import { useState, useEffect, useCallback } from "react"
import { Link } from "@tanstack/react-router"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Calendar, TrendingUp, TrendingDown, Minus } from "lucide-react"

interface EarningsEvent {
  symbol: string
  name: string
  date: string
  epsActual: number | null
  epsEstimated: number | null
  revenueActual: number | null
  revenueEstimated: number | null
  time: string
}

export function CalendarPage() {
  const [earnings, setEarnings] = useState<EarningsEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [economic, setEconomic] = useState<Record<string, { name: string; value: string; date: string }>>({})

  const load = useCallback(async () => {
    const today = new Date()
    const from = today.toISOString().split("T")[0]
    const to = new Date(today.getTime() + 30 * 86400000).toISOString().split("T")[0]

    try {
      const [eRes, fredRes] = await Promise.allSettled([
        fetch(`/api/fmp/earnings-calendar?from=${from}&to=${to}`),
        fetch("/api/fred/dashboard"),
      ])
      if (eRes.status === "fulfilled" && eRes.value.ok) {
        setEarnings(await eRes.value.json())
      }
      if (fredRes.status === "fulfilled" && fredRes.value.ok) {
        setEconomic(await fredRes.value.json())
      }
    } catch {}
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  const grouped = earnings.reduce<Record<string, EarningsEvent[]>>((acc, e) => {
    const date = e.date
    if (!acc[date]) acc[date] = []
    acc[date].push(e)
    return acc
  }, {})

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Calendar className="h-6 w-6" />Market Calendar
        </h1>
        <p className="text-muted-foreground text-sm">Upcoming earnings and economic indicators</p>
      </div>

      {Object.keys(economic).length > 0 && (
        <div>
          <h2 className="text-lg font-semibold mb-3">Economic Indicators (FRED)</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Object.entries(economic).map(([id, data]) => (
              <Card key={id}>
                <CardContent className="pt-6">
                  <div className="text-sm text-muted-foreground">{data.name}</div>
                  <div className="text-2xl font-bold">{data.value === "." ? "--" : data.value}</div>
                  <div className="text-xs text-muted-foreground">{data.date}</div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="text-lg font-semibold mb-3">Earnings Calendar (Next 30 Days)</h2>
        {loading ? (
          <div className="text-center py-12 text-muted-foreground">Loading calendar...</div>
        ) : earnings.length === 0 ? (
          <Card>
            <CardContent className="text-center py-12 text-muted-foreground">
              <p>No upcoming earnings found.</p>
              <p className="text-sm mt-1">(Requires FMP API key — add FMP_API_KEY to .env.local)</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).map(([date, events]) => (
              <Card key={date}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    {new Date(date + "T12:00:00").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
                  </CardTitle>
                  <CardDescription>{events.length} reporting</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Symbol</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Time</TableHead>
                        <TableHead>EPS Est.</TableHead>
                        <TableHead>Revenue Est.</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {events.map((e, i) => (
                        <TableRow key={i}>
                          <TableCell>
                            <Link to={`/stock/${e.symbol}`} className="font-medium hover:underline">{e.symbol}</Link>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">{e.name || e.symbol}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{e.time || "N/A"}</Badge>
                          </TableCell>
                          <TableCell className="text-sm">
                            {e.epsEstimated ? `$${e.epsEstimated.toFixed(2)}` : "--"}
                          </TableCell>
                          <TableCell className="text-sm">
                            {e.revenueEstimated ? `$${(e.revenueEstimated / 1e9).toFixed(1)}B` : "--"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
