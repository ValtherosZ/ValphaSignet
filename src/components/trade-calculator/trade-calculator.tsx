import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Calculator, TrendingDown, TrendingUp, DollarSign } from "lucide-react"

export function TradeCalculator() {
  const [accountSize, setAccountSize] = useState("50000")
  const [riskPercent, setRiskPercent] = useState("2")
  const [entryPrice, setEntryPrice] = useState("")
  const [stopLoss, setStopLoss] = useState("")
  const [takeProfit, setTakeProfit] = useState("")

  const account = parseFloat(accountSize) || 0
  const riskPct = parseFloat(riskPercent) || 0
  const entry = parseFloat(entryPrice) || 0
  const sl = parseFloat(stopLoss) || 0
  const tp = parseFloat(takeProfit) || 0

  const riskPerShare = entry && sl ? Math.abs(entry - sl) : 0
  const dollarRisk = account * (riskPct / 100)
  const positionSize = riskPerShare > 0 ? Math.floor(dollarRisk / riskPerShare) : 0
  const totalCost = entry * positionSize
  const rrRatio = riskPerShare > 0 && tp ? Math.abs(tp - entry) / riskPerShare : 0
  const potentialLoss = positionSize * riskPerShare
  const potentialGain = tp && entry ? positionSize * Math.abs(tp - entry) : 0

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Calculator className="h-6 w-6" />Trade Calculator
        </h1>
        <p className="text-muted-foreground text-sm">Calculate optimal position size based on your risk tolerance</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Inputs</CardTitle>
            <CardDescription>Configure your trade parameters</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Account Size ($)</label>
                <Input type="number" value={accountSize} onChange={(e) => setAccountSize(e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Risk Per Trade (%)</label>
                <Input type="number" step="0.5" min="0.1" max="100" value={riskPercent} onChange={(e) => setRiskPercent(e.target.value)} />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Entry Price ($)</label>
              <Input type="number" step="0.01" placeholder="e.g. 150.00" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-red-500">Stop Loss ($)</label>
                <Input type="number" step="0.01" placeholder="e.g. 145.00" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-green-500">Take Profit ($)</label>
                <Input type="number" step="0.01" placeholder="e.g. 165.00" value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Position Size</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-4xl font-bold">{positionSize} <span className="text-lg text-muted-foreground font-normal">shares</span></div>
              <div className="text-sm text-muted-foreground mt-1">
                Total cost: ${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              {positionSize > 0 && (
                <div className="text-xs text-muted-foreground mt-1">
                  {((totalCost / account) * 100).toFixed(1)}% of account
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-3 gap-4">
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1">
                  <DollarSign className="h-4 w-4" />Dollar Risk
                </div>
                <div className="text-2xl font-bold">${dollarRisk.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-red-500 mb-1">
                  <TrendingDown className="h-4 w-4" />Max Loss
                </div>
                <div className="text-2xl font-bold text-red-500">${potentialLoss.toFixed(2)}</div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-2 text-sm text-green-600 mb-1">
                  <TrendingUp className="h-4 w-4" />Target Gain
                </div>
                <div className="text-2xl font-bold text-green-600">${potentialGain.toFixed(2)}</div>
              </CardContent>
            </Card>
          </div>

          {rrRatio > 0 && (
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm text-muted-foreground">Risk:Reward Ratio</div>
                    <div className="text-3xl font-bold">{rrRatio.toFixed(1)}:1</div>
                  </div>
                  <div className={`text-lg font-semibold px-3 py-1 rounded-full ${
                    rrRatio >= 3 ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                    rrRatio >= 2 ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                    rrRatio >= 1 ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400" :
                    "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                  }`}>
                    {rrRatio >= 3 ? "Excellent" : rrRatio >= 2 ? "Good" : rrRatio >= 1 ? "Fair" : "Poor"}
                  </div>
                </div>
                {riskPerShare > 0 && (
                  <div className="mt-3 text-sm text-muted-foreground">
                    Risk/share: ${riskPerShare.toFixed(2)}
                    {tp > 0 && <> | Reward/share: ${Math.abs(tp - entry).toFixed(2)}</>}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
