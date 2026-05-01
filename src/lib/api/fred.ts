const FRED_BASE = "https://api.stlouisfed.org/fred"

function getKey(): string {
  return (typeof process !== "undefined" && process.env?.FRED_API_KEY) || ""
}

async function fredFetch(path: string, params: Record<string, string> = {}): Promise<any> {
  const key = getKey()
  if (!key) return null
  const url = new URL(`${FRED_BASE}${path}`)
  url.searchParams.set("api_key", key)
  url.searchParams.set("file_type", "json")
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const res = await fetch(url.toString())
  if (!res.ok) throw new Error(`FRED ${res.status}`)
  return res.json()
}

export async function getSeries(seriesId: string, limit = 30): Promise<any> {
  return fredFetch("/series/observations", {
    series_id: seriesId,
    sort_order: "desc",
    limit: String(limit),
  })
}

export async function getSeriesInfo(seriesId: string): Promise<any> {
  return fredFetch("/series", { series_id: seriesId })
}

export const FRED_INDICATORS = {
  DGS10: { name: "10-Year Treasury", unit: "%" },
  DGS2: { name: "2-Year Treasury", unit: "%" },
  DFF: { name: "Fed Funds Rate", unit: "%" },
  CPIAUCSL: { name: "CPI (All Items)", unit: "Index" },
  UNRATE: { name: "Unemployment Rate", unit: "%" },
  GDP: { name: "GDP", unit: "Bil.$" },
  VIXCLS: { name: "VIX", unit: "" },
  T10Y2Y: { name: "10Y-2Y Spread", unit: "%" },
} as const

export async function getEconomicDashboard(): Promise<Record<string, { name: string; value: string; date: string }>> {
  const result: Record<string, { name: string; value: string; date: string }> = {}
  const entries = Object.entries(FRED_INDICATORS)
  const promises = entries.map(async ([id, info]) => {
    try {
      const data = await getSeries(id, 1)
      if (data?.observations?.[0]) {
        const obs = data.observations[0]
        result[id] = { name: info.name, value: obs.value, date: obs.date }
      }
    } catch {}
  })
  await Promise.allSettled(promises)
  return result
}
