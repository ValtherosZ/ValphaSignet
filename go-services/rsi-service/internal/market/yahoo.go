package market

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"time"

	"github.com/valtherosz-ui/rsi-service/internal/domain"
)

// YahooProvider fetches daily closes from Yahoo Finance's public chart API.
// Unlike Finnhub's /stock/candle (paid), Yahoo's /v8/finance/chart is free.
type YahooProvider struct {
	HTTP *http.Client
}

func NewYahooProvider() *YahooProvider {
	return &YahooProvider{HTTP: &http.Client{Timeout: 10 * time.Second}}
}

type yahooChartResponse struct {
	Chart struct {
		Result []struct {
			Timestamp []int64 `json:"timestamp"`
			Indicators struct {
				Quote []struct {
					Close []interface{} `json:"close"` // may contain null
				} `json:"quote"`
			} `json:"indicators"`
		} `json:"result"`
		Error interface{} `json:"error"`
	} `json:"chart"`
}

// DailyCloses fetches ~1 year of daily closes (from/to are ignored — Yahoo uses range).
func (y *YahooProvider) DailyCloses(ctx context.Context, symbol string, _, _ int64) ([]domain.Candle, error) {
	url := fmt.Sprintf(
		"https://query1.finance.yahoo.com/v8/finance/chart/%s?range=1y&interval=1d",
		symbol,
	)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	// Yahoo requires a browser User-Agent.
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")

	resp, err := y.HTTP.Do(req)
	if err != nil {
		return nil, fmt.Errorf("yahoo request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("yahoo returned status %d", resp.StatusCode)
	}

	var yr yahooChartResponse
	if err := json.NewDecoder(resp.Body).Decode(&yr); err != nil {
		return nil, fmt.Errorf("decode yahoo response: %w", err)
	}
	if len(yr.Chart.Result) == 0 || yr.Chart.Error != nil {
		return nil, fmt.Errorf("yahoo returned no data")
	}

	result := yr.Chart.Result[0]
	if len(result.Indicators.Quote) == 0 {
		return nil, fmt.Errorf("yahoo returned no quote data for %s", symbol)
	}
	closes := result.Indicators.Quote[0].Close
	out := make([]domain.Candle, 0, len(result.Timestamp))
	for i, ts := range result.Timestamp {
		if i >= len(closes) {
			break
		}
		// closes[i] may be null → skip
		if closeVal, ok := closes[i].(float64); ok {
			out = append(out, domain.Candle{
				Date:  time.Unix(ts, 0).UTC().Format("2006-01-02"),
				Close: closeVal,
			})
		}
	}

	if len(out) == 0 {
		return nil, fmt.Errorf("yahoo returned no valid closes for %s", symbol)
	}
	return out, nil
}
