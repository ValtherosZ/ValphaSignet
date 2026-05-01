import { useState, useEffect, useCallback } from "react"
import { useParams, Link } from "@tanstack/react-router"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ArrowLeft, TrendingUp, TrendingDown, FileText, BarChart3, Newspaper, Users, DollarSign, ExternalLink } from "lucide-react"
import { ResponsiveContainer, ComposedChart, CandlestickBar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Bar } from "recharts"

interface OHLCVCandle {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

interface Filing {
  form: string
  filingDate: string
  primaryDocument: string
  primaryDocDescription: string
  accessionNumber: string
}

interface InsiderTrade {
  transactionDate: string
  reportingCik: string
  transactionType: string
  securitiesOwned: number
  securitiesTransacted: number
  type: string
  link: string
  reportingName: string
}

export function StockDetailPage() {
  const { symbol } = useParams({ strict: false }) as { symbol: string }
  const [tab, setTab] = useState("chart")
  const [history, setHistory] = useState<OHLCVCandle[]>([])
  const [range, setRange] = useState("1y")
  const [loading, setLoading] = useState(true)
  const [filings, setFilings] = useState<Filing[]>([])
  const [insider, setInsider] = useState<InsiderTrade[]>([])
  const [news, setNews] = useState<any[]>([])
  const [facts, setFacts] = useState<Record<string, any>>({})
  const [profile, setProfile] = useState<any>(null)

  const loadHistory = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/yf/history?symbol=${symbol}&range=${range}&interval=1d`)
      if (res.ok) setHistory(await res.json())
    } catch {}
    setLoading(false)
  }, [symbol, range])

  useEffect(() => { loadHistory() }, [loadHistory])

  useEffect(() => {
    fetch(`/api/sec/filings?symbol=${symbol}&limit=10`).then(r => r.json()).then(d => Array.isArray(d) && setFilings(d)).catch(() => {})
    fetch(`/api/fmp/insider-trading?symbol=${symbol}`).then(r => r.json()).then(d => Array.isArray(d) && setInsider(d)).catch(() => {})
    fetch(`/api/yf/news?symbol=${symbol}`).then(r => r.json()).then(d => Array.isArray(d) && setNews(d)).catch(() => {})
    fetch(`/api/sec/facts?symbol=${symbol}`).then(r => r.json()).then(d => d && typeof d === "object" && !Array.isArray(d) && setFacts(d)).catch(() => {})
    fetch(`/api/fmp/profile?symbol=${symbol}`).then(r => r.json()).then(d => d?.profile && setProfile(d.profile)).catch(() => {})
  }, [symbol])

  const latestCandle = history[history.length - 1]
  const prevCandle = history[history.length - 2]
  const change = latestCandle && prevCandle ? latestCandle.close - prevCandle.close : 0
  const changePct = prevCandle?.close ? (change / prevCandle.close) * 100 : 0

  const chartData = history.map((c) => ({
    ...c,
    bullish: c.close >= c.open,
  }))

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link to="/"><Button variant="ghost" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              {symbol}
              {profile?.companyName && <span className="text-lg text-muted-foreground font-normal">— {profile.companyName}</span>}
            </h1>
            {latestCandle && (
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xl font-semibold">${latestCandle.close.toFixed(2)}</span>
                <span className={`flex items-center ${change >= 0 ? "text-green-600" : "text-red-600"}`}>
                  {change >= 0 ? <TrendingUp className="h-4 w-4 mr-1" /> : <TrendingDown className="h-4 w-4 mr-1" />}
                  {change >= 0 ? "+" : ""}{change.toFixed(2)} ({changePct >= 0 ? "+" : ""}{changePct.toFixed(2)}%)
                </span>
              </div>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {["5d", "1mo", "3mo", "6mo", "1y", "5y"].map((r) => (
            <Button key={r} variant={range === r ? "default" : "outline"} size="sm" onClick={() => setRange(r)}>
              {r.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="chart"><BarChart3 className="h-4 w-4 mr-1" />Chart</TabsTrigger>
          <TabsTrigger value="filings"><FileText className="h-4 w-4 mr-1" />SEC Filings</TabsTrigger>
          <TabsTrigger value="insider"><Users className="h-4 w-4 mr-1" />Insider Trading</TabsTrigger>
          <TabsTrigger value="news"><Newspaper className="h-4 w-4 mr-1" />News</TabsTrigger>
          <TabsTrigger value="financials"><DollarSign className="h-4 w-4 mr-1" />Financials</TabsTrigger>
        </TabsList>

        <TabsContent value="chart">
          <Card>
            <CardHeader>
              <CardTitle>Price History</CardTitle>
              <CardDescription>{range === "5d" ? "5 day" : range.toUpperCase()} daily chart</CardDescription>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="text-center py-12 text-muted-foreground">Loading chart...</div>
              ) : history.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">No data available</div>
              ) : (
                <div className="h-[400px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" className="opacity-30" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                      <YAxis yAxisId="price" tick={{ fontSize: 11 }} domain={["auto", "auto"]} tickFormatter={(v) => `$${v}`} />
                      <YAxis yAxisId="volume" orientation="right" tick={{ fontSize: 11 }} tickFormatter={(v) => `${(v / 1e6).toFixed(0)}M`} />
                      <Tooltip
                        content={({ payload }) => {
                          if (!payload?.length) return null
                          const d = payload[0].payload as OHLCVCandle
                          return (
                            <div className="bg-popover border rounded-lg p-3 text-sm shadow-lg">
                              <div className="font-medium">{d.date}</div>
                              <div>O: ${d.open.toFixed(2)}</div>
                              <div>H: ${d.high.toFixed(2)}</div>
                              <div>L: ${d.low.toFixed(2)}</div>
                              <div>C: ${d.close.toFixed(2)}</div>
                              <div className="text-muted-foreground">Vol: {(d.volume / 1e6).toFixed(1)}M</div>
                            </div>
                          )
                        }}
                      />
                      <Bar yAxisId="volume" dataKey="volume" fill="#94a3b8" opacity={0.3} />
                      <Line yAxisId="price" type="monotone" dataKey="close" stroke="#3b82f6" strokeWidth={2} dot={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="filings">
          <Card>
            <CardHeader>
              <CardTitle>SEC Filings</CardTitle>
              <CardDescription>Latest filings from SEC EDGAR</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {filings.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">No filings found</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Form</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead>Filing Date</TableHead>
                      <TableHead></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filings.map((f, i) => (
                      <TableRow key={i}>
                        <TableCell><Badge variant="outline">{f.form}</Badge></TableCell>
                        <TableCell className="text-sm">{f.primaryDocDescription || f.form}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">{f.filingDate}</TableCell>
                        <TableCell>
                          <a
                            href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${symbol}&type=${f.form}&dateb=&owner=include&count=10`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Button variant="ghost" size="sm"><ExternalLink className="h-3 w-3" /></Button>
                          </a>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="insider">
          <Card>
            <CardHeader>
              <CardTitle>Insider Trading</CardTitle>
              <CardDescription>Recent insider transactions (FMP)</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {insider.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">No insider data available (requires FMP API key)</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Shares</TableHead>
                      <TableHead>Owned</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {insider.map((t, i) => (
                      <TableRow key={i}>
                        <TableCell className="font-medium text-sm">{t.reportingName}</TableCell>
                        <TableCell>
                          <Badge variant={t.transactionType?.includes("P") ? "default" : "destructive"}>
                            {t.transactionType || t.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{t.transactionDate}</TableCell>
                        <TableCell className="text-sm">{t.securitiesTransacted?.toLocaleString()}</TableCell>
                        <TableCell className="text-sm">{t.securitiesOwned?.toLocaleString()}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="news">
          <Card>
            <CardHeader>
              <CardTitle>News</CardTitle>
              <CardDescription>Latest news for {symbol}</CardDescription>
            </CardHeader>
            <CardContent>
              {news.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">No news available</div>
              ) : (
                <div className="space-y-4">
                  {news.map((item, i) => (
                    <a key={i} href={item.link || item.url} target="_blank" rel="noopener noreferrer" className="block p-4 rounded-lg hover:bg-accent transition-colors">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <h4 className="font-medium text-sm">{item.title}</h4>
                          <p className="text-xs text-muted-foreground mt-1">{item.publisher || item.source}</p>
                        </div>
                        {item.thumbnail?.resolutions?.[0]?.url && (
                          <img src={item.thumbnail.resolutions[0].url} alt="" className="w-16 h-16 rounded object-cover flex-shrink-0" />
                        )}
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="financials">
          <Card>
            <CardHeader>
              <CardTitle>Financial Data (SEC XBRL)</CardTitle>
              <CardDescription>Key financial metrics from SEC filings</CardDescription>
            </CardHeader>
            <CardContent>
              {Object.keys(facts).length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">No financial data available</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Metric</TableHead>
                      <TableHead>Latest</TableHead>
                      <TableHead>Previous</TableHead>
                      <TableHead>2 Quarters Ago</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {Object.entries(facts).map(([key, values]: [string, any]) => (
                      <TableRow key={key}>
                        <TableCell className="font-medium text-sm">{key.replace(/([A-Z])/g, " $1").trim()}</TableCell>
                        {(Array.isArray(values) ? values : []).slice(0, 3).map((v: any, i: number) => (
                          <TableCell key={i} className="text-sm">
                            {typeof v.value === "number"
                              ? v.value > 1e9 ? `$${(v.value / 1e9).toFixed(1)}B`
                              : v.value > 1e6 ? `$${(v.value / 1e6).toFixed(1)}M`
                              : v.value > 1e3 ? `$${(v.value / 1e3).toFixed(1)}K`
                              : `$${v.value.toFixed(2)}`
                              : v.value}
                            <span className="text-xs text-muted-foreground ml-2">{v.date?.split("-")[0]}</span>
                          </TableCell>
                        ))}
                        {(!Array.isArray(values) || values.length < 3) && Array.from({ length: Math.max(0, 3 - (Array.isArray(values) ? values.length : 0)) }).map((_, i) => (
                          <TableCell key={`empty-${i}`}>--</TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
