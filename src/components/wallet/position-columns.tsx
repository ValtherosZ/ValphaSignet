import type { ColumnDef } from "@tanstack/react-table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DataTableSortHeader } from "@/components/ui/data-table"
import { ArrowDownRight, ArrowUpRight, X } from "lucide-react"
import type { WalletPosition, WalletStrategy } from "@/hooks/use-wallet-data"

export interface PositionTableMeta {
  strategies: WalletStrategy[]
  livePrices: Record<string, number>
  staleSymbols: string[]
  onEdit: (pos: WalletPosition) => void
  onClose: (pos: WalletPosition) => void
}

function calcRR(entry: number, sl: number | null, tp: number | null): number | null {
  if (!sl || !tp) return null
  const risk = Math.abs(entry - sl)
  const reward = Math.abs(tp - entry)
  if (risk === 0) return null
  return reward / risk
}

export function getPositionColumns(): ColumnDef<WalletPosition>[] {
  return [
    {
      accessorKey: "symbol",
      header: ({ column }) => <DataTableSortHeader column={column}>Symbol</DataTableSortHeader>,
      cell: ({ row, table }) => {
        const meta = table.options.meta as PositionTableMeta
        const pos = row.original
        const isStale = meta.staleSymbols.includes(pos.symbol)
        return (
          <span className="font-medium">
            {pos.symbol}
            {isStale && (
              <span className="ml-1.5 text-[10px] bg-orange-500/20 text-orange-600 dark:text-orange-400 px-1 rounded font-medium">
                STALE
              </span>
            )}
          </span>
        )
      },
    },
    {
      id: "strategy",
      header: "Strategy",
      cell: ({ row, table }) => {
        const meta = table.options.meta as PositionTableMeta
        const strategy = meta.strategies.find((s) => s.id === row.original.strategy_id)
        if (!strategy) return null
        return (
          <Badge variant="outline" className="gap-1">
            <span className={`h-2 w-2 rounded-full ${strategy.color}`} />
            {strategy.name}
          </Badge>
        )
      },
      enableSorting: false,
    },
    {
      accessorKey: "average_cost",
      header: ({ column }) => <DataTableSortHeader column={column}>Entry</DataTableSortHeader>,
      cell: ({ row, table }) => (
        <button
          onClick={() => (table.options.meta as PositionTableMeta).onEdit(row.original)}
          className="hover:underline cursor-pointer"
        >
          ${row.original.average_cost.toFixed(2)}
        </button>
      ),
    },
    {
      id: "current",
      header: "Current",
      cell: ({ row, table }) => {
        const meta = table.options.meta as PositionTableMeta
        const price = meta.livePrices[row.original.symbol] ?? row.original.average_cost
        return <span className="font-medium">${price.toFixed(2)}</span>
      },
    },
    {
      accessorKey: "quantity",
      header: ({ column }) => <DataTableSortHeader column={column}>Shares</DataTableSortHeader>,
      cell: ({ row, table }) => (
        <button
          onClick={() => (table.options.meta as PositionTableMeta).onEdit(row.original)}
          className="hover:underline cursor-pointer"
        >
          {row.original.quantity}
        </button>
      ),
    },
    {
      id: "stop_loss",
      header: "Stop Loss",
      cell: ({ row, table }) => {
        const meta = table.options.meta as PositionTableMeta
        const pos = row.original
        const onEdit = () => meta.onEdit(pos)
        const slRisk = pos.stop_loss ? Math.abs(pos.average_cost - pos.stop_loss) * pos.quantity : null
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              {pos.stop_loss ? (
                <button onClick={onEdit} className="text-muted-foreground hover:underline cursor-pointer">
                  ${pos.stop_loss.toFixed(2)}
                </button>
              ) : (
                <button onClick={onEdit} className="text-muted-foreground hover:underline cursor-pointer text-xs">
                  Set SL
                </button>
              )}
            </TooltipTrigger>
            {slRisk !== null && (
              <TooltipContent>
                <p>Max Risk: -${slRisk.toFixed(2)}</p>
              </TooltipContent>
            )}
          </Tooltip>
        )
      },
      enableSorting: false,
    },
    {
      id: "take_profit",
      header: "Take Profit",
      cell: ({ row, table }) => {
        const meta = table.options.meta as PositionTableMeta
        const pos = row.original
        const onEdit = () => meta.onEdit(pos)
        const tpGain = pos.take_profit ? Math.abs(pos.take_profit - pos.average_cost) * pos.quantity : null
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              {pos.take_profit ? (
                <button onClick={onEdit} className="text-green-500 hover:underline cursor-pointer">
                  ${pos.take_profit.toFixed(2)}
                </button>
              ) : (
                <button onClick={onEdit} className="text-muted-foreground hover:underline cursor-pointer text-xs">
                  Set TP
                </button>
              )}
            </TooltipTrigger>
            {tpGain !== null && (
              <TooltipContent>
                <p>Target Gain: +${tpGain.toFixed(2)}</p>
              </TooltipContent>
            )}
          </Tooltip>
        )
      },
      enableSorting: false,
    },
    {
      id: "rr",
      header: "R:R",
      cell: ({ row }) => {
        const pos = row.original
        const rr = calcRR(pos.average_cost, pos.stop_loss, pos.take_profit)
        return (
          <Tooltip>
            <TooltipTrigger asChild>
              {rr ? (
                <Badge variant={rr >= 2 ? "default" : rr >= 1 ? "secondary" : "destructive"} className="cursor-default">
                  {rr.toFixed(1)}:1
                </Badge>
              ) : (
                <span className="text-muted-foreground text-xs">--</span>
              )}
            </TooltipTrigger>
            {rr && pos.stop_loss && pos.take_profit && (
              <TooltipContent>
                <p>Risk ${Math.abs(pos.average_cost - pos.stop_loss).toFixed(2)}/share</p>
                <p>Reward ${Math.abs(pos.take_profit - pos.average_cost).toFixed(2)}/share</p>
              </TooltipContent>
            )}
          </Tooltip>
        )
      },
      enableSorting: false,
    },
    {
      id: "pnl",
      header: "P&L",
      cell: ({ row, table }) => {
        const meta = table.options.meta as PositionTableMeta
        const pos = row.original
        const price = meta.livePrices[pos.symbol] ?? pos.average_cost
        const pnl = (price - pos.average_cost) * pos.quantity
        const pnlPct = pos.average_cost > 0 ? ((price - pos.average_cost) / pos.average_cost) * 100 : 0
        return (
          <div className={`flex items-center ${pnl >= 0 ? "text-green-600" : "text-muted-foreground"}`}>
            {pnl >= 0 ? <ArrowUpRight className="h-3 w-3 mr-1" /> : <ArrowDownRight className="h-3 w-3 mr-1" />}
            ${Math.abs(pnl).toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(1)}%)
          </div>
        )
      },
      enableSorting: false,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row, table }) => (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => (table.options.meta as PositionTableMeta).onClose(row.original)}
        >
          <X className="h-4 w-4" />
        </Button>
      ),
      enableSorting: false,
    },
  ]
}
