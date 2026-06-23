const SEC_BASE = "https://data.sec.gov"
const SEC_SEARCH = "https://efts.sec.gov/LATEST"

const headers = {
  "User-Agent": "ValphaSignet Dashboard contact@valphasignet.dev",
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
  cik: string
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
      cik,
    })
  }
  return results
}

export interface SECFactDataPoint {
  value: number | null
  end: string | null
  fiscalYear: number | null
  fiscalPeriod: string | null
  form: string | null
}

export interface SECCompanyFact {
  metric: string
  label: string
  unit: string
  data: SECFactDataPoint[]
}

const METRIC_LABELS: Record<string, string> = {
  Revenues: "Revenue",
  RevenueFromContractWithCustomerExcludingAssessedTax: "Revenue (Contract)",
  NetIncomeLoss: "Net Income",
  EarningsPerShareBasic: "EPS (Basic)",
  EarningsPerShareDiluted: "EPS (Diluted)",
  TotalAssets: "Total Assets",
  TotalLiabilities: "Total Liabilities",
  StockholdersEquity: "Stockholders Equity",
  OperatingIncomeLoss: "Operating Income",
  GrossProfit: "Gross Profit",
  CostOfRevenue: "Cost of Revenue",
  ResearchAndDevelopmentExpense: "R&D Expense",
  CashAndCashEquivalentsAtCarryingValue: "Cash",
  LongTermDebt: "Long-Term Debt",
  ShortTermDebt: "Short-Term Debt",
  InterestExpense: "Interest Expense",
  CommonStockSharesOutstanding: "Shares Outstanding",
  DividendsPaid: "Dividends Paid",
}

const KEY_METRICS = [
  "Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax",
  "NetIncomeLoss", "EarningsPerShareBasic", "EarningsPerShareDiluted",
  "TotalAssets", "TotalLiabilities", "StockholdersEquity",
  "OperatingIncomeLoss", "GrossProfit", "CostOfRevenue",
  "ResearchAndDevelopmentExpense", "CashAndCashEquivalentsAtCarryingValue",
  "LongTermDebt", "ShortTermDebt", "InterestExpense",
  "CommonStockSharesOutstanding", "DividendsPaid",
]

function extractFacts(units: any): SECCompanyFact[] {
  const results: SECCompanyFact[] = []
  for (const metric of KEY_METRICS) {
    if (!units[metric]) continue
    const entries = units[metric].units
    const unitKey = Object.keys(entries)[0]
    if (!unitKey) continue
    const vals = entries[unitKey]
    const filtered = vals
      .filter((v: any) => v.form === "10-K" || v.form === "10-Q")
      .slice(-8)
    results.push({
      metric,
      label: METRIC_LABELS[metric] || metric,
      unit: unitKey,
      data: filtered.map((v: any) => ({
        value: v.val ?? null,
        end: v.end || null,
        fiscalYear: v.fy ?? null,
        fiscalPeriod: v.fp ?? null,
        form: v.form || null,
      })),
    })
  }
  return results
}

export async function getCompanyFactsStructured(symbol: string): Promise<SECCompanyFact[]> {
  const cik = await lookupCIK(symbol)
  if (!cik) return []
  const res = await fetch(`${SEC_BASE}/api/xbrl/companyfacts/CIK${cik}.json`, { headers })
  if (!res.ok) return []
  const data = await res.json()
  const units = data.facts?.["us-gaep"] || data.facts?.["us-gaap"] || {}
  return extractFacts(units)
}

export async function getCompanyFacts(symbol: string): Promise<Record<string, any>> {
  const cik = await lookupCIK(symbol)
  if (!cik) return {}
  const res = await fetch(`${SEC_BASE}/api/xbrl/companyfacts/CIK${cik}.json`, { headers })
  if (!res.ok) return {}
  const data = await res.json()
  const facts: Record<string, any> = {}
  const units = data.facts?.["us-gaep"] || data.facts?.["us-gaap"] || {}
  for (const metric of KEY_METRICS) {
    if (!units[metric]) continue
    const entries = units[metric].units
    const unitKey = Object.keys(entries)[0]
    if (!unitKey) continue
    const vals = entries[unitKey]
    const latest = vals.filter((v: any) => v.form === "10-K" || v.form === "10-Q").slice(-4)
    facts[metric] = latest.map((v: any) => ({
      value: v.val,
      date: v.end || v.filed,
      form: v.form,
    }))
  }
  return facts
}

export function getLatestValue(facts: SECCompanyFact[], metric: string): number | null {
  const fact = facts.find(f => f.metric === metric)
  if (!fact || fact.data.length === 0) return null
  return fact.data[fact.data.length - 1]?.value ?? null
}
