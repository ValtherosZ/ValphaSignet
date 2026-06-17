package httpx

import (
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/valtherosz-ui/rsi-service/internal/domain"
	"github.com/valtherosz-ui/rsi-service/internal/store"
)

const (
	defaultPeriod = 14
	maxPeriod     = 100
	seriesLimit   = 180             // number of points rendered in the sparkline
	historyWindow = 365 * 24 * 3600 // ~1 year of daily candles (seconds)
	publicUserID  = "public"        // RSI is public market data; cache is shared globally
)

// GetRSI handles GET /api/rsi?symbol=AAPL&period=14.
//
// It returns an HTML fragment (Content-Type: text/html) intended to be swapped
// into the page by HTMX (hx-get / hx-swap). RSI is public market data, so the
// endpoint is unauthenticated and the cache is keyed globally by symbol+period.
func (a *App) GetRSI(w http.ResponseWriter, r *http.Request) {
	symbol := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("symbol")))
	if symbol == "" {
		writeHTML(w, http.StatusBadRequest, errorHTML("Symbol is required"))
		return
	}

	period := defaultPeriod
	if v := r.URL.Query().Get("period"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 2 && n <= maxPeriod {
			period = n
		}
	}

	ctx := r.Context()

	// Serve fresh cache if available.
	if entry, err := a.Store.Get(ctx, publicUserID, symbol, period); err == nil && time.Since(entry.UpdatedAt) <= a.Cfg.CacheTTL {
		renderRSICard(w, domain.RSIResponse{
			Symbol:    symbol,
			Period:    period,
			Value:     entry.Value,
			Signal:    entry.Signal,
			UpdatedAt: entry.UpdatedAt,
			Series:    entry.Series,
		})
		return
	} else if err != nil && err != store.ErrNotFound {
		a.logf("rsi: cache read error for %s: %v", symbol, err)
	}

	// Fetch daily closes (~1 year).
	now := time.Now().Unix()
	candles, err := a.Provider.DailyCloses(ctx, symbol, now-historyWindow, now)
	if err != nil {
		a.logf("rsi: provider error for %s: %v", symbol, err)
		writeHTML(w, http.StatusBadGateway, errorHTML("RSI unavailable"))
		return
	}
	if len(candles) <= period {
		writeHTML(w, http.StatusBadRequest, errorHTML("Insufficient price history"))
		return
	}

	rsi := domain.ComputeRSI(candles, period)
	last := len(candles) - 1
	value := rsi[last]
	signal := domain.SignalFromRSI(value)

	start := period
	if last-seriesLimit+1 > start {
		start = last - seriesLimit + 1
	}
	series := make([]domain.RSIPoint, 0, last-start+1)
	for i := start; i <= last; i++ {
		series = append(series, domain.RSIPoint{
			Date:  candles[i].Date,
			Close: round(candles[i].Close, 4),
			RSI:   round(rsi[i], 4),
		})
	}

	// Persist (best-effort).
	if err := a.Store.Upsert(ctx, publicUserID, symbol, period, value, signal, series); err != nil {
		a.logf("rsi: cache write error for %s: %v", symbol, err)
	}

	renderRSICard(w, domain.RSIResponse{
		Symbol:    symbol,
		Period:    period,
		Value:     round(value, 4),
		Signal:    signal,
		UpdatedAt: time.Now().UTC(),
		Series:    series,
	})
}

func (a *App) healthz(w http.ResponseWriter, r *http.Request) {
	if err := a.Store.Ping(r.Context()); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, domain.ErrorResponse{Error: "database unavailable"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func round(v float64, places int) float64 {
	f := math.Pow(10, float64(places))
	return math.Round(v*f) / f
}
