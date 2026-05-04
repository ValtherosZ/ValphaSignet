import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ExternalLink } from "lucide-react"
import { Skeleton } from "@/components/ui/skeleton"

interface Filing {
  form: string
  filingDate?: string | null
  primaryDocument?: string | null
  primaryDocDescription?: string | null
  accessionNumber?: string | null
}

const FORM_COLORS: Record<string, string> = {
  "10-K": "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  "10-Q": "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  "8-K": "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
  "4": "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
  "S-1": "bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200",
  "DEF 14A": "bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-200",
}

function formBadgeClass(form: string) {
  return FORM_COLORS[form] || ""
}

export function SECFilingsTable({ filings, loading }: { filings: Filing[]; loading: boolean }) {
  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>SEC Filings</CardTitle>
          <CardDescription>Loading filings from SEC EDGAR...</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </CardContent>
      </Card>
    )
  }

  return (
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
                  <TableCell>
                    <Badge variant="outline" className={formBadgeClass(f.form)}>{f.form}</Badge>
                  </TableCell>
                  <TableCell className="text-sm">{f.primaryDocDescription || f.form}</TableCell>
                  <TableCell className="text-muted-foreground text-sm">{f.filingDate}</TableCell>
                  <TableCell>
                    <a
                      href={`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${f.accessionNumber || ""}&type=${f.form}&dateb=&owner=include&count=10`}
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
  )
}
