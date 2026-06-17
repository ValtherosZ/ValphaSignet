package market

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/valtherosz-ui/rsi-service/internal/domain"
)

// Provider returns daily closes for a symbol between two unix timestamps.
type Provider interface {
	DailyCloses(ctx context.Context, symbol string, from, to int64) ([]domain.Candle, error)
}

// Finnhub implements Provider using Finnhub's /stock/candle endpoint.
type Finnhub struct {
	APIKey string
	HTTP   *http.Client
}

// NewFinnhub constructs a Finnhub provider with a sane HTTP timeout.
func NewFinnhub(apiKey string) *Finnhub {
	return &Finnhub{
		APIKey: apiKey,
		HTTP:   &http.Client{Timeout: 10 * time.Second},
	}
}

type finnhubCandles struct {
	Status string    `json:"s"` // "ok" on success
	T      []int64   `json:"t"` // unix seconds
	C      []float64 `json:"c"` // closes
	O      []float64 `json:"o"`
	H      []float64 `json:"h"`
	L      []float64 `json:"l"`
	V      []float64 `json:"v"`
}

// DailyCloses fetches daily ("D" resolution) candles and returns chronological closes.
func (f *Finnhub) DailyCloses(ctx context.Context, symbol string, from, to int64) ([]domain.Candle, error) {
	url := fmt.Sprintf(
		"https://finnhub.io/api/v1/stock/candle?symbol=%s&resolution=D&from=%d&to=%d&token=%s",
		symbol, from, to, f.APIKey,
	)

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}

	resp, err := f.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("finnhub request: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("finnhub returned status %d", resp.StatusCode)
	}

	var fc finnhubCandles
	if err := json.NewDecoder(resp.Body).Decode(&fc); err != nil {
		return nil, fmt.Errorf("decode finnhub response: %w", err)
	}

	if fc.Status != "ok" || len(fc.C) == 0 || len(fc.T) != len(fc.C) {
		return nil, fmt.Errorf("finnhub returned no data (status=%q)", fc.Status)
	}

	out := make([]domain.Candle, len(fc.C))
	for i := range fc.C {
		out[i] = domain.Candle{
			Date:  time.Unix(fc.T[i], 0).UTC().Format("2006-01-02"),
			Close: fc.C[i],
		}
	}
	return out, nil
}
