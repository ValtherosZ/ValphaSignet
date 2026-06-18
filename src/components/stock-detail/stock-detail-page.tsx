import { useState, useEffect, useCallback } from "react"
import { useParams } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BarChart3, FileText, Newspaper, Users, DollarSign } from "lucide-react"
import { CompanyHeader } from "./company-header"
import { LivePriceChart } from "./live-price-chart"
import { StockChartSync } from "@/components/charts/stock-chart-sync"
import { CandlestickChart } from "@/components/charts/candlestick-chart"
import { TvFinnhubChart } from "./tv-finnhub-chart"
import { RsiCard } from "./rsi-card"
import { SECFilingsTable } from "./tabs/sec-filings-tab"
import { InsiderTradingTable } from "./tabs/insider-trading-tab"
import { NewsTab } from "./tabs/news-tab"
import { FinancialMetricsCard } from "./tabs/financial-metrics-tab"
import {
  useSECFilings,
  useInsiderTrades,
  useUnifiedFinancials,
} from "@/hooks/queries/use-stock-data"

interface OHLCVCandle {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

const RANGE_LABELS: Record<string, string> = {
  "5d": "5 day",
  "1mo": "1 month",
  "3mo": "3 month",
  "6mo": "6 month",
  "1y": "1 year",
  "5y": "5 year",
}

export function StockDetailPage() {
  const { symbol } = useParams({ strict: false }) as { symbol: string }
  const [tab, setTab] = useState("chart")
  const [range, setRange] = useState("1y")
  const [history, setHistory] = useState<OHLCVCandle[]>([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [news, setNews] = useState<any[]>([])

  const filingsQuery = useSECFilings(symbol)
  const insiderQuery = useInsiderTrades(symbol)
  const financialsQuery = useUnifiedFinancials(symbol)

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true)
    try {
      const res = await fetch(`/api/yf/history?symbol=${symbol}&range=${range}&interval=1d`)
      if (res.ok) setHistory(await res.json())
    } catch {}
    setHistoryLoading(false)
  }, [symbol, range])

  useEffect(() => { loadHistory() }, [loadHistory])

  useEffect(() => {
    fetch(`/api/yf/news?symbol=${symbol}`).then(r => r.json()).then(d => Array.isArray(d) && setNews(d)).catch(() => {})
  }, [symbol])

  const latestCandle = history[history.length - 1]
  const prevCandle = history[history.length - 2]
  const change = latestCandle && prevCandle ? latestCandle.close - prevCandle.close : 0
  const changePct = prevCandle?.close ? (change / prevCandle.close) * 100 : 0

  return (
    <div className="space-y-6">
      <CompanyHeader
        symbol={symbol}
        companyName={financialsQuery.data?.companyName}
        latestClose={latestCandle?.close}
        change={change}
        changePct={changePct}
        loading={false}
      >
        <div className="flex gap-2">
          {["5d", "1mo", "3mo", "6mo", "1y", "5y"].map((r) => (
            <Button key={r} variant={range === r ? "default" : "outline"} size="sm" onClick={() => setRange(r)}>
              {r.toUpperCase()}
            </Button>
          ))}
        </div>
      </CompanyHeader>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="chart"><BarChart3 className="h-4 w-4 mr-1" />Chart</TabsTrigger>
          <TabsTrigger value="filings"><FileText className="h-4 w-4 mr-1" />SEC Filings</TabsTrigger>
          <TabsTrigger value="insider"><Users className="h-4 w-4 mr-1" />Insider Trading</TabsTrigger>
          <TabsTrigger value="news"><Newspaper className="h-4 w-4 mr-1" />News</TabsTrigger>
          <TabsTrigger value="financials"><DollarSign className="h-4 w-4 mr-1" />Financials</TabsTrigger>
        </TabsList>

        <TabsContent value="chart">
          <div className="space-y-6">
            <LivePriceChart symbol={symbol} />
            <Card>
              <CardHeader>
                <CardTitle>Price History</CardTitle>
                <CardDescription>{RANGE_LABELS[range] || range} daily</CardDescription>
              </CardHeader>
              <CardContent>
                <StockChartSync data={history} loading={historyLoading} valuePrefix="$" />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Candlestick</CardTitle>
                <CardDescription>{RANGE_LABELS[range] || range} OHLC price action</CardDescription>
              </CardHeader>
              <CardContent>
                {historyLoading ? (
                  <Skeleton className="h-[400px] w-full" />
                ) : (
                  <CandlestickChart
                    data={history.map((c) => ({ time: c.date, open: c.open, high: c.high, low: c.low, close: c.close }))}
                    height={400}
                  />
                )}
              </CardContent>
            </Card>
            <TvFinnhubChart symbol={symbol} />
            <RsiCard symbol={symbol} />
          </div>
        </TabsContent>

        <TabsContent value="filings">
          <SECFilingsTable filings={filingsQuery.data || []} loading={filingsQuery.isLoading} />
        </TabsContent>

        <TabsContent value="insider">
          <InsiderTradingTable trades={insiderQuery.data || []} loading={insiderQuery.isLoading} />
        </TabsContent>

        <TabsContent value="news">
          <NewsTab news={news} loading={false} />
        </TabsContent>

        <TabsContent value="financials">
          <FinancialMetricsCard data={financialsQuery.data} loading={financialsQuery.isLoading} />
        </TabsContent>
      </Tabs>
    </div>
  )
}
