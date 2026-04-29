"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { ArrowUpRight, ArrowDownRight, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useMarketIndices, useMultipleQuotes } from "@/hooks/use-market-data"
import { APIStatusIndicator } from "@/components/api-status-indicator"
import { useCallback } from "react"

const topMoverSymbols = ["NVDA", "TSLA", "AMZN", "META"]

export function MarketOverview() {
  const { indices, loading: indicesLoading, error: indicesError, refetch: refetchIndices } = useMarketIndices()
  const {
    quotes: topMovers,
    loading: moversLoading,
    error: moversError,
    isDemo,
    refetch: refetchMovers,
  } = useMultipleQuotes(topMoverSymbols)

  const handleRefresh = useCallback(() => {
    refetchIndices()
    refetchMovers()
  }, [refetchIndices, refetchMovers])

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Market Indices</CardTitle>
            <CardDescription>Major market performance</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <APIStatusIndicator isDemo={false} error={indicesError} loading={indicesLoading} />
            <Button variant="outline" size="icon" onClick={handleRefresh}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {indicesLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="space-y-1">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-3 w-16" />
                  </div>
                  <div className="space-y-1 text-right">
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-3 w-12" />
                  </div>
                </div>
              ))}
            </div>
          ) : indicesError ? (
            <div className="text-center text-red-500 py-4">
              <p>Failed to load market data</p>
              <Button variant="outline" size="sm" onClick={handleRefresh} className="mt-2 bg-transparent">
                Retry
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {indices.map((index) => (
                <div key={index.symbol} className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">{index.name}</div>
                    <div className="text-sm text-muted-foreground">{index.symbol}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium">${index.price.toFixed(2)}</div>
                    <div
                      className={`text-sm flex items-center justify-end ${index.changePercent >= 0 ? "text-green-600" : "text-red-600"}`}
                    >
                      {index.changePercent >= 0 ? (
                        <ArrowUpRight className="h-3 w-3 mr-1" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3 mr-1" />
                      )}
                      {index.changePercent >= 0 ? "+" : ""}{index.changePercent.toFixed(2)}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Top Movers</CardTitle>
            <CardDescription>Biggest gainers and losers</CardDescription>
          </div>
          <APIStatusIndicator isDemo={isDemo} error={moversError} loading={moversLoading} />
        </CardHeader>
        <CardContent>
          {moversLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="flex items-center justify-between">
                  <Skeleton className="h-4 w-12" />
                  <Skeleton className="h-6 w-16" />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {topMovers.map((stock) => (
                <div key={stock.symbol} className="flex items-center justify-between">
                  <div className="font-medium">{stock.symbol}</div>
                  <Badge variant={stock.change >= 0 ? "default" : "destructive"}>
                    {stock.change >= 0 ? "+" : ""}
                    {stock.changePercent.toFixed(2)}%
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
