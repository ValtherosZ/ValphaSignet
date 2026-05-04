import { z } from "zod"

const nullableNum = z.number().nullable().catch(null)
const nullableStr = z.string().nullable().catch(null)

const emptyProfile = {
  symbol: "", companyName: "", currency: null, exchange: null, exchangeShortName: null,
  sector: null, industry: null, website: null, ceo: null, description: null,
  marketCap: null, beta: null, price: null, lastDiv: null, range: null,
  changes: null, volAvg: null, mktCap: null, priceAvg50: null, priceAvg200: null,
  cik: null, isin: null, cusip: null,
}

export const CompanyProfileSchema = z.object({
  symbol: z.string().catch(""),
  companyName: z.string().catch(""),
  currency: nullableStr,
  exchange: nullableStr,
  exchangeShortName: nullableStr,
  sector: nullableStr,
  industry: nullableStr,
  website: nullableStr,
  ceo: nullableStr,
  description: nullableStr,
  marketCap: nullableNum,
  beta: nullableNum,
  price: nullableNum,
  lastDiv: nullableNum,
  range: nullableStr,
  changes: nullableNum,
  volAvg: nullableNum,
  mktCap: nullableNum,
  priceAvg50: nullableNum,
  priceAvg200: nullableNum,
  cik: nullableStr,
  isin: nullableStr,
  cusip: nullableStr,
}).catch(emptyProfile)

const emptyRating = {
  symbol: "", ratingRecommendation: null, ratingScore: null,
  ratingDetailsDCFScore: null, ratingDetailsROEScore: null,
  ratingDetailsROAScore: null, ratingDetailsPBScore: null, ratingDetailsPEScore: null,
}

export const CompanyRatingSchema = z.object({
  symbol: z.string().catch(""),
  ratingRecommendation: nullableStr,
  ratingScore: nullableNum,
  ratingDetailsDCFScore: nullableNum,
  ratingDetailsROEScore: nullableNum,
  ratingDetailsROAScore: nullableNum,
  ratingDetailsPBScore: nullableNum,
  ratingDetailsPEScore: nullableNum,
}).catch(emptyRating)

const emptyInsiderTrade = {
  symbol: "", name: "", title: null, transactionDate: null,
  transactionType: null, transactionQuantity: 0, transactionPrice: null,
  transactionAmount: null, sharesOwned: null, type: null,
}

export const InsiderTradeSchema = z.object({
  symbol: z.string().catch(""),
  name: z.string().catch(""),
  title: nullableStr,
  transactionDate: nullableStr,
  transactionType: nullableStr,
  transactionQuantity: z.number().catch(0),
  transactionPrice: nullableNum,
  transactionAmount: nullableNum,
  sharesOwned: nullableNum,
  type: nullableStr,
}).catch(emptyInsiderTrade)

export const InsiderTradesResponseSchema = z.array(InsiderTradeSchema).catch([])

const emptyDCF = { symbol: "", date: null, dcf: null, stockPrice: null }

export const DCFValuationSchema = z.object({
  symbol: z.string().catch(""),
  date: nullableStr,
  dcf: nullableNum,
  stockPrice: nullableNum,
}).catch(emptyDCF)

export const FMPProfileResponseSchema = z.object({
  profile: CompanyProfileSchema,
  rating: CompanyRatingSchema,
}).catch({ profile: emptyProfile, rating: emptyRating })
