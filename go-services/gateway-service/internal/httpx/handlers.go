package httpx

import (
	"net/http"
	"strconv"
	"time"

	"github.com/valtherosz-ui/gateway-service/internal/domain"
)

func (a *App) healthz(w http.ResponseWriter, r *http.Request) {
	if err := a.Store.Ping(r.Context()); err != nil {
		writeJSON(w, http.StatusServiceUnavailable, domain.ErrorResponse{Error: "database unavailable"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// GET /api/quote?symbol=AAPL
func (a *App) getQuote(w http.ResponseWriter, r *http.Request) {
	symbol := sanitizeSymbol(r.URL.Query().Get("symbol"))
	if symbol == "" {
		writeError(w, http.StatusBadRequest, "symbol is required")
		return
	}
	q, err := a.FH.Quote(r.Context(), symbol)
	if err != nil {
		a.logf("quote %s: %v", symbol, err)
		writeError(w, http.StatusBadGateway, "quote unavailable")
		return
	}
	writeJSON(w, http.StatusOK, q)
}

// GET /api/candle?symbol=AAPL&resolution=D&from=&to=  (or &days=30)
func (a *App) getCandle(w http.ResponseWriter, r *http.Request) {
	symbol := sanitizeSymbol(r.URL.Query().Get("symbol"))
	if symbol == "" {
		writeError(w, http.StatusBadRequest, "symbol is required")
		return
	}
	resolution := strParam(r, "resolution", "D")
	from, to := rangeParams(r)
	c, err := a.FH.Candle(r.Context(), symbol, resolution, from, to)
	if err != nil {
		a.logf("candle %s: %v", symbol, err)
		writeError(w, http.StatusBadGateway, "candle unavailable")
		return
	}
	writeJSON(w, http.StatusOK, c)
}

// GET /api/metric?symbol=AAPL
func (a *App) getMetric(w http.ResponseWriter, r *http.Request) {
	symbol := sanitizeSymbol(r.URL.Query().Get("symbol"))
	if symbol == "" {
		writeError(w, http.StatusBadRequest, "symbol is required")
		return
	}
	m, err := a.FH.Metric(r.Context(), symbol)
	if err != nil {
		a.logf("metric %s: %v", symbol, err)
		writeError(w, http.StatusBadGateway, "fundamentals unavailable")
		return
	}
	writeJSON(w, http.StatusOK, m)
}

// GET /api/news?symbol=&limit=
func (a *App) getNews(w http.ResponseWriter, r *http.Request) {
	symbol := sanitizeSymbol(r.URL.Query().Get("symbol"))
	limit := intParam(r, "limit", 20)
	n, err := a.FH.News(r.Context(), symbol, limit)
	if err != nil {
		a.logf("news %s: %v", symbol, err)
		writeError(w, http.StatusBadGateway, "news unavailable")
		return
	}
	writeJSON(w, http.StatusOK, n)
}

// --- helpers ---

func sanitizeSymbol(s string) string {
	out := make([]byte, 0, len(s))
	for i := 0; i < len(s); i++ {
		c := s[i]
		if (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '.' || c == '-' || c == ':' {
			out = append(out, c)
		}
	}
	// uppercase to normalize (Finnhub symbols are case-insensitive for equities)
	for i := range out {
		if out[i] >= 'a' && out[i] <= 'z' {
			out[i] -= 32
		}
	}
	return string(out)
}

func strParam(r *http.Request, key, def string) string {
	if v := r.URL.Query().Get(key); v != "" {
		return v
	}
	return def
}

func intParam(r *http.Request, key string, def int) int {
	if v := r.URL.Query().Get(key); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n >= 0 {
			return n
		}
	}
	return def
}

// rangeParams resolves from/to unix seconds, defaulting to the last 30 days.
func rangeParams(r *http.Request) (int64, int64) {
	now := time.Now().Unix()
	from := now - 30*24*60*60
	if v := r.URL.Query().Get("from"); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			from = n
		}
	}
	to := now
	if v := r.URL.Query().Get("to"); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			to = n
		}
	}
	if v := r.URL.Query().Get("days"); v != "" {
		if days, err := strconv.Atoi(v); err == nil && days > 0 {
			from = now - int64(days)*24*60*60
		}
	}
	return from, to
}
