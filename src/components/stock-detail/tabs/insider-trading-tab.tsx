import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Skeleton } from "@/components/ui/skeleton"

interface InsiderTrade {
  transactionDate?: string | null
  reportingCik?: string | null
  transactionType?: string | null
  securitiesOwned?: number | null
  securitiesTransacted?: number | null
  type?: string | null
  link?: string | null
  reportingName?: string | null
  name?: string | null
  transactionQuantity?: number
  transactionPrice?: number | null
  transactionAmount?: number | null
  sharesOwned?: number | null
  title?: string | null
}

function isBuy(trade: InsiderTrade): boolean {
  const t = (trade.transactionType || trade.type || "").toUpperCase()
  return t.includes("P") || t.includes("BUY") || t.includes("PURCHASE")
}

function formatAmount(val: number | undefined | null): string {
  if (val == null) return "--"
  if (Math.abs(val) >= 1e9) return `$${(val / 1e9).toFixed(1)}B`
  if (Math.abs(val) >= 1e6) return `$${(val / 1e6).toFixed(1)}M`
  if (Math.abs(val) >= 1e3) return `$${(val / 1e3).toFixed(1)}K`
  return `$${val.toFixed(0)}`
}

export function InsiderTradingTable({ trades, loading }: { trades: InsiderTrade[]; loading: boolean }) {
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Insider Trading</CardTitle>
          <CardDescription>Loading insider transactions...</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </CardContent>
      </Card>
    )
  }

  const buys = trades.filter(isBuy)
  const sells = trades.filter(t => !isBuy(t))
  const totalBuyVol = buys.reduce((s, t) => s + (t.securitiesTransacted || t.transactionQuantity || 0), 0)
  const totalSellVol = sells.reduce((s, t) => s + (t.securitiesTransacted || t.transactionQuantity || 0), 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Insider Trading</CardTitle>
        <CardDescription>Recent insider transactions</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {trades.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">No insider data available (requires FMP API key)</div>
        ) : (
          <>
            <div className="px-6 py-3 flex gap-6 text-sm border-b">
              <span className="text-green-600 font-medium">{buys.length} Buys ({totalBuyVol.toLocaleString()} shares)</span>
              <span className="text-muted-foreground font-medium">{sells.length} Sells ({totalSellVol.toLocaleString()} shares)</span>
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Shares</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Owned</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trades.map((t, i) => {
                  const buy = isBuy(t)
                  const shares = t.securitiesTransacted || t.transactionQuantity || 0
                  const amount = t.transactionAmount || (shares && t.transactionPrice ? shares * t.transactionPrice : null)
                  return (
                    <TableRow key={i}>
                      <TableCell className="font-medium text-sm">{t.reportingName || t.name || "--"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{t.title || "--"}</TableCell>
                      <TableCell>
                        <Badge variant={buy ? "default" : "destructive"} className="text-xs">
                          {t.transactionType || t.type || "--"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{t.transactionDate || "--"}</TableCell>
                      <TableCell className={`text-sm ${buy ? "text-green-600" : "text-muted-foreground"}`}>
                        {shares ? shares.toLocaleString() : "--"}
                      </TableCell>
                      <TableCell className="text-sm">{formatAmount(amount)}</TableCell>
                      <TableCell className="text-sm">{(t.securitiesOwned || t.sharesOwned)?.toLocaleString() || "--"}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </>
        )}
      </CardContent>
    </Card>
  )
}
