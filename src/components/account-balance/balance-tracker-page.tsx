import { useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DollarSign, TrendingUp, TrendingDown, ArrowUpRight, ArrowDownRight, Trash2 } from "lucide-react"
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts"
import { LogBalanceDialog } from "./log-balance-dialog"
import type { BalanceEntry } from "@/lib/db/types"
import { queryKeys } from "@/lib/queries/keys"

const TYPE_COLORS: Record<string, string> = {
  deposit: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300",
  withdrawal: "bg-muted text-muted-foreground dark:bg-muted-foreground dark:text-muted-foreground",
  trade_pnl: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-300",
  manual: "bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-300",
  adjustment: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-300",
}

function fmt(n: number) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function BalanceTrackerPage() {
  const queryClient = useQueryClient()
  const { data: entries = [], isLoading: loading } = useQuery({
    queryKey: queryKeys.portfolio.balanceEntries(),
    queryFn: async () => {
      const res = await fetch("/api/assets?section=balances")
      if (!res.ok) throw new Error("Failed to load")
      const data = await res.json()
      return (data.entries ?? []) as BalanceEntry[]
    },
    staleTime: 30_000,
  })

  async function handleDelete(id: string) {
    if (!confirm("Delete this entry?")) return
    try {
      await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "deleteBalanceEntry", id }),
      })
      queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.balanceEntries() })
    } catch (err) {
      console.error(err)
    }
  }

  const sorted = useMemo(() => [...entries].sort((a, b) => a.date.localeCompare(b.date)), [entries])

  const stats = useMemo(() => {
    if (sorted.length === 0) return { current: 0, first: 0, deposits: 0, withdrawals: 0, change: 0, changePct: 0 }
    const current = sorted[sorted.length - 1].balance
    const first = sorted[0].balance
    const deposits = entries.filter((e) => e.type === "deposit").reduce((s, e) => s + (e.amount ?? 0), 0)
    const withdrawals = entries.filter((e) => e.type === "withdrawal").reduce((s, e) => s + (e.amount ?? 0), 0)
    const change = current - first
    const changePct = first !== 0 ? (change / first) * 100 : 0
    return { current, first, deposits, withdrawals, change, changePct }
  }, [sorted, entries])

  const chartData = useMemo(
    () =>
      sorted.map((e) => ({
        date: e.date,
        balance: e.balance,
      })),
    [sorted],
  )

  const cards = [
    {
      title: "Current Balance",
      value: `$${fmt(stats.current)}`,
      sub: `${stats.change >= 0 ? "+" : ""}$${fmt(stats.change)} total`,
      color: stats.change >= 0 ? "text-green-600" : "text-muted-foreground",
      icon: DollarSign,
    },
    {
      title: "Growth",
      value: `${stats.changePct >= 0 ? "+" : ""}${stats.changePct.toFixed(2)}%`,
      sub: "Since first entry",
      color: stats.changePct >= 0 ? "text-green-600" : "text-muted-foreground",
      icon: stats.changePct >= 0 ? TrendingUp : TrendingDown,
    },
    {
      title: "Deposits",
      value: `$${fmt(stats.deposits)}`,
      sub: "Total deposited",
      color: "text-green-600",
      icon: ArrowUpRight,
    },
    {
      title: "Withdrawals",
      value: `$${fmt(stats.withdrawals)}`,
      sub: "Total withdrawn",
      color: "text-muted-foreground",
      icon: ArrowDownRight,
    },
  ]

  if (loading) {
    return <div className="p-6 text-muted-foreground">Loading...</div>
  }

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Account Balance</h1>
          <p className="text-muted-foreground">Track your account balance over time</p>
        </div>
        <LogBalanceDialog onSaved={() => queryClient.invalidateQueries({ queryKey: queryKeys.portfolio.balanceEntries() })} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{c.title}</CardTitle>
              <c.icon className={`h-4 w-4 ${c.color}`} />
            </CardHeader>
            <CardContent>
              <div className="text-xl md:text-2xl font-bold">{c.value}</div>
              <p className={`text-xs ${c.color}`}>{c.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {chartData.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Balance Over Time</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="balanceGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="date" className="text-xs" tick={{ fill: "hsl(var(--muted-foreground))" }} />
                  <YAxis className="text-xs" tick={{ fill: "hsl(var(--muted-foreground))" }} tickFormatter={(v: number) => `$${(v / 1000).toFixed(0)}k`} />
                  <Tooltip
                    formatter={(value: number) => [`$${fmt(value)}`, "Balance"]}
                    contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))" }}
                  />
                  <Area type="monotone" dataKey="balance" stroke="hsl(var(--primary))" fill="url(#balanceGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Entries</CardTitle>
        </CardHeader>
        <CardContent>
          {sorted.length === 0 ? (
            <p className="text-muted-foreground text-sm">No entries yet. Click "Log Balance" to add your first entry.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Balance</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="w-[50px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...sorted].reverse().map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="font-medium">{entry.date}</TableCell>
                    <TableCell>${fmt(entry.balance)}</TableCell>
                    <TableCell>
                      <Badge className={TYPE_COLORS[entry.type] ?? ""}>{entry.type.replace("_", " ")}</Badge>
                    </TableCell>
                    <TableCell>{entry.amount != null ? `$${fmt(entry.amount)}` : "—"}</TableCell>
                    <TableCell className="text-muted-foreground">{entry.note ?? "—"}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(entry.id)}>
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
