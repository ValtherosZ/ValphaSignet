import { createFileRoute } from "@tanstack/react-router"
import { StockDetailPage } from "@/components/stock-detail/stock-detail-page"

export const Route = createFileRoute("/_dashboard/stock/$symbol")({
  component: StockDetailPage,
  errorComponent: ({ error }) => (
    <div className="flex items-center justify-center p-8">
      <div className="text-center space-y-4">
        <h2 className="text-xl font-bold">Failed to load stock</h2>
        <p className="text-muted-foreground text-sm">{error?.message || "Unknown error"}</p>
        <button onClick={() => window.history.back()} className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90">Go Back</button>
      </div>
    </div>
  ),
})
