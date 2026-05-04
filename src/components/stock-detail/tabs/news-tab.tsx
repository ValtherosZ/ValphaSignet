import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

interface NewsItem {
  title?: string
  publisher?: string
  source?: string
  link?: string
  url?: string
  thumbnail?: { resolutions?: { url: string }[] }
}

export function NewsTab({ news, loading }: { news: NewsItem[]; loading: boolean }) {
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>News</CardTitle>
          <CardDescription>Loading news...</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>News</CardTitle>
        <CardDescription>Latest headlines</CardDescription>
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
  )
}
