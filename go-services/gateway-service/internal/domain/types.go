package domain

import "time"

// ErrorResponse is the standard JSON error envelope returned by the gateway.
type ErrorResponse struct {
	Error string `json:"error"`
}

// Quote is the cleaned real-time quote served by GET /api/quote.
// Fields are decoded from Finnhub /quote then re-emitted under explicit names.
type Quote struct {
	Symbol        string  `json:"symbol"`
	Current       float64 `json:"current"`
	Change        float64 `json:"change"`
	PercentChange float64 `json:"percent_change"`
	High          float64 `json:"high"`
	Low           float64 `json:"low"`
	Open          float64 `json:"open"`
	PrevClose     float64 `json:"prev_close"`
	Time          int64   `json:"time"`
}

// CandleSeries is the cleaned OHLCV history served by GET /api/candle.
type CandleSeries struct {
	Symbol     string    `json:"symbol"`
	Resolution string    `json:"resolution"`
	Time       []int64   `json:"time"`
	Open       []float64 `json:"open"`
	High       []float64 `json:"high"`
	Low        []float64 `json:"low"`
	Close      []float64 `json:"close"`
	Volume     []float64 `json:"volume"`
}

// Fundamentals is the cleaned fundamental metric set served by GET /api/metric.
// Values that Finnhub omits are reported as 0; the frontend treats 0 as "n/a".
type Fundamentals struct {
	Symbol       string  `json:"symbol"`
	ROE          float64 `json:"roe"`
	GrossMargin  float64 `json:"gross_margin"`
	NetMargin    float64 `json:"net_margin"`
	PE           float64 `json:"pe"`
	EPS          float64 `json:"eps"`
	MarketCap    float64 `json:"market_cap"`
	DividendYield float64 `json:"dividend_yield"`
	Beta         float64 `json:"beta"`
}

// NewsItem is the cleaned market/company news item served by GET /api/news.
type NewsItem struct {
	Category string    `json:"category"`
	DateTime time.Time `json:"datetime"`
	Headline string    `json:"headline"`
	Source   string    `json:"source"`
	Summary  string    `json:"summary"`
	URL      string    `json:"url"`
	Image    string    `json:"image"`
	Related  string    `json:"related"`
}

// Trade is the optimized real-time tick streamed over the WebSocket proxy.
// It is the minimal subset of a Finnhub trade frame that charts need.
type Trade struct {
	Symbol string  `json:"s"`
	Price  float64 `json:"p"`
	Time   int64   `json:"t"`
	Volume float64 `json:"v"`
}

// PortfolioStats is the user-scoped summary backing the HTMX fragment.
type PortfolioStats struct {
	TotalValue   float64 `json:"total_value"`
	DailyChange  float64 `json:"daily_change"`
	DailyReturn  float64 `json:"daily_return"`
	TotalCost    float64 `json:"total_cost"`
	TotalReturn  float64 `json:"total_return"`
	CashBalance  float64 `json:"cash_balance"`
	OpenPositions int    `json:"open_positions"`
}
