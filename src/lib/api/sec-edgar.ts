const SEC_BASE = "https://data.sec.gov"
const SEC_SEARCH = "https://efts.sec.gov/LATEST"

const headers = {
  "User-Agent": "TradeHub Dashboard contact@tradehub.dev",
  "Accept": "application/json",
}

let cikCache: Record<string, string> = {}

async function lookupCIK(symbol: string): Promise<string | null> {
  if (cikCache[symbol]) return cikCache[symbol]
  try {
    const res = await fetch(`${SEC_BASE}/files/company_tickers.json`, { headers })
    const data = await res.json()
    for (const entry of Object.values(data) as any[]) {
      if (entry.ticker === symbol.toUpperCase()) {
        const cik = String(entry.cik_str).padStart(10, "0")
        cikCache[symbol] = cik
        return cik
      }
    }
  } catch {}
  return null
}

export interface SECFiled {
  form: string
  filingDate: string
  reportDate: string
  primaryDocument: string
  primaryDocDescription: string
  accessionNumber: string
}

export async function getFilings(symbol: string, formType?: string, limit = 10): Promise<SECFiled[]> {
  const cik = await lookupCIK(symbol)
  if (!cik) return []

  const res = await fetch(`${SEC_BASE}/submissions/CIK${cik}.json`, { headers })
  const data = await res.json()
  const recent = data.filings?.recent
  if (!recent) return []

  const results: SECFiled[] = []
  for (let i = 0; i < recent.form.length && results.length < limit; i++) {
    if (formType && recent.form[i] !== formType) continue
    results.push({
      form: recent.form[i],
      filingDate: recent.filingDate[i],
      reportDate: recent.reportDate[i],
      primaryDocument: recent.primaryDocument[i],
      primaryDocDescription: recent.primaryDocDescription[i],
      accessionNumber: recent.accessionNumber[i],
    })
  }
  return results
}

export async function getCompanyFacts(symbol: string): Promise<Record<string, any>> {
  const cik = await lookupCIK(symbol)
  if (!cik) return {}

  const res = await fetch(`${SEC_BASE}/api/xbrl/companyfacts/CIK${cik}.json`, { headers })
  if (!res.ok) return {}
  const data = await res.json()
  const facts: Record<string, any> = {}

  const units = data.facts?.["us-gaap"] || {}
  const keyMetrics = [
    "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax",
    "NetIncomeLoss", "EarningsPerShareBasic", "EarningsPerShareDiluted",
    "TotalAssets", "TotalLiabilities", "StockholdersEquity",
    "OperatingIncomeLoss", "GrossProfit", "CostOfRevenue",
    "ResearchAndDevelopmentExpense", "CashAndCashEquivalentsAtCarryingValue",
  ]

  for (const metric of keyMetrics) {
    if (units[metric]) {
      const entries = units[metric].units
      const unitKey = Object.keys(entries)[0]
      if (unitKey) {
        const vals = entries[unitKey]
        const latest = vals.filter((v: any) => v.form === "10-K" || v.form === "10-Q").slice(-4)
        facts[metric] = latest.map((v: any) => ({
          value: v.val,
          date: v.end || v.filed,
          form: v.form,
        }))
      }
    }
  }
  return facts
}
