import { z } from "zod"

const nullableNum = z.number().nullable().catch(null)
const nullableStr = z.string().nullable().catch(null)

const FactDataPointSchema = z.object({
  value: z.number().nullable().catch(null),
  end: z.string().nullable().catch(null),
  fiscalYear: z.number().nullable().catch(null),
  fiscalPeriod: z.string().nullable().catch(null),
  form: nullableStr,
  filed: nullableStr,
})

export const CompanyFactSchema = z.object({
  metric: z.string().catch(""),
  label: z.string().catch(""),
  unit: z.string().catch(""),
  data: z.array(FactDataPointSchema).catch([]),
})

export const CompanyFactsResponseSchema = z.object({
  symbol: z.string().catch(""),
  facts: z.array(CompanyFactSchema).catch([]),
}).catch({ symbol: "", facts: [] })

const emptyFiling = {
  form: "", filingDate: null, reportDate: null,
  primaryDocument: null, primaryDocDescription: null, accessionNumber: null,
}

export const SECFilingSchema = z.object({
  form: z.string().catch(""),
  filingDate: nullableStr,
  reportDate: nullableStr,
  primaryDocument: nullableStr,
  primaryDocDescription: nullableStr,
  accessionNumber: nullableStr,
}).catch(emptyFiling)

export const SECFilingsResponseSchema = z.array(SECFilingSchema).catch([])
