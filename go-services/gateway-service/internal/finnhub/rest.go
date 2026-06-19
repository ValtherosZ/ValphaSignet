package finnhub

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/valtherosz-ui/gateway-service/internal/domain"
)

// RESTClient is a typed, caching REST client for the subset of Finnhub endpoints
// the dashboard needs. The API key never leaves the server.
type RESTClient struct {
	APIKey string
	Base   string
	HTTP   *http.Client
	ttl    time.Duration

	mu    sync.Mutex
	cache map[string]cacheEntry
}

type cacheEntry struct {
	at   time.Time
	data any
}

// NewRESTClient constructs a cached Finnhub REST client.
func NewRESTClient(apiKey, base string, ttl time.Duration) *RESTClient {
	return &RESTClient{
		APIKey: apiKey,
		Base:   base,
		HTTP:   &http.Client{Timeout: 10 * time.Second},
		ttl:    ttl,
		cache:  make(map[string]cacheEntry),
	}
}

func (c *RESTClient) get(ctx context.Context, path string, out any) error {
	url := fmt.Sprintf("%s%s&token=%s", c.Base, path, c.APIKey)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("finnhub request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("finnhub %s returned status %d", path, resp.StatusCode)
	}
	if err := json.NewDecoder(resp.Body).Decode(out); err != nil {
		return fmt.Errorf("decode finnhub %s: %w", path, err)
	}
	return nil
}

func (c *RESTClient) cached(key string, fill func() (any, error)) (any, error) {
	c.mu.Lock()
	if e, ok := c.cache[key]; ok && time.Since(e.at) <= c.ttl {
		c.mu.Unlock()
		return e.data, nil
	}
	c.mu.Unlock()

	data, err := fill()
	if err != nil {
		return nil, err
	}
	c.mu.Lock()
	c.cache[key] = cacheEntry{at: time.Now(), data: data}
	c.mu.Unlock()
	return data, nil
}

// --- /quote ---

type rawQuote struct {
	C  float64 `json:"c"`
	D  float64 `json:"d"`
	DP float64 `json:"dp"`
	H  float64 `json:"h"`
	L  float64 `json:"l"`
	O  float64 `json:"o"`
	PC float64 `json:"pc"`
	T  int64   `json:"t"`
}

func (c *RESTClient) Quote(ctx context.Context, symbol string) (*domain.Quote, error) {
	v, err := c.cached("quote:"+symbol, func() (any, error) {
		var r rawQuote
		if err := c.get(ctx, "/quote?symbol="+symbol, &r); err != nil {
			return nil, err
		}
		return &domain.Quote{
			Symbol: symbol, Current: r.C, Change: r.D, PercentChange: r.DP,
			High: r.H, Low: r.L, Open: r.O, PrevClose: r.PC, Time: r.T,
		}, nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*domain.Quote), nil
}

// --- /stock/candle ---

type rawCandles struct {
	S string    `json:"s"`
	T []int64   `json:"t"`
	O []float64 `json:"o"`
	C []float64 `json:"c"`
	H []float64 `json:"h"`
	L []float64 `json:"l"`
	V []float64 `json:"v"`
}

// Candle fetches OHLCV history. from/to are unix seconds; resolution is e.g. "D","60","5".
func (c *RESTClient) Candle(ctx context.Context, symbol, resolution string, from, to int64) (*domain.CandleSeries, error) {
	key := fmt.Sprintf("candle:%s:%s:%d:%d", symbol, resolution, from, to)
	v, err := c.cached(key, func() (any, error) {
		path := fmt.Sprintf("/stock/candle?symbol=%s&resolution=%s&from=%d&to=%d", symbol, resolution, from, to)
		var r rawCandles
		if err := c.get(ctx, path, &r); err != nil {
			return nil, err
		}
		if r.S != "ok" {
			return nil, fmt.Errorf("finnhub candle status %q", r.S)
		}
		return &domain.CandleSeries{
			Symbol: symbol, Resolution: resolution,
			Time: r.T, Open: r.O, High: r.H, Low: r.L, Close: r.C, Volume: r.V,
		}, nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*domain.CandleSeries), nil
}

// --- /stock/metric ---

type rawMetric struct {
	Metric     map[string]string `json:"metric"`
	MetricType string            `json:"metricType"`
	Symbol     string            `json:"symbol"`
}

func num(m map[string]string, key string) float64 {
	if v, ok := m[key]; ok {
		if f, err := strconv.ParseFloat(v, 64); err == nil {
			return f
		}
	}
	return 0
}

func (c *RESTClient) Metric(ctx context.Context, symbol string) (*domain.Fundamentals, error) {
	v, err := c.cached("metric:"+symbol, func() (any, error) {
		var r rawMetric
		if err := c.get(ctx, "/stock/metric?symbol="+symbol+"&metric=all", &r); err != nil {
			return nil, err
		}
		m := r.Metric
		return &domain.Fundamentals{
			Symbol:        symbol,
			ROE:           num(m, "roeTTM"),
			GrossMargin:   num(m, "grossMarginTTM"),
			NetMargin:     num(m, "netProfitMarginTTM"),
			PE:            num(m, "peNormalizedAnnual"),
			EPS:           num(m, "epsTTM"),
			MarketCap:     num(m, "marketCapitalization"),
			DividendYield: num(m, "dividendYieldTTM"),
			Beta:          num(m, "beta"),
		}, nil
	})
	if err != nil {
		return nil, err
	}
	return v.(*domain.Fundamentals), nil
}

// --- /news ---

type rawNews struct {
	Category string `json:"category"`
	DateTime int64  `json:"datetime"`
	Headline string `json:"headline"`
	Source   string `json:"source"`
	Summary  string `json:"summary"`
	URL      string `json:"url"`
	Image    string `json:"image"`
	Related  string `json:"related"`
}

// News fetches general market news (no symbol) or company news (with symbol).
func (c *RESTClient) News(ctx context.Context, symbol string, limit int) ([]domain.NewsItem, error) {
	path := "/news?category=general"
	if symbol != "" {
		now := time.Now()
		from := now.AddDate(0, 0, -7).Unix()
		path = fmt.Sprintf("/company-news?symbol=%s&from=%d&to=%d", symbol, from, now.Unix())
	}
	v, err := c.cached("news:"+symbol, func() (any, error) {
		var raw []rawNews
		if err := c.get(ctx, path, &raw); err != nil {
			return nil, err
		}
		if limit > 0 && len(raw) > limit {
			raw = raw[:limit]
		}
		out := make([]domain.NewsItem, 0, len(raw))
		for _, n := range raw {
			out = append(out, domain.NewsItem{
				Category: n.Category,
				DateTime: time.Unix(n.DateTime, 0).UTC(),
				Headline: n.Headline,
				Source:   n.Source,
				Summary:  n.Summary,
				URL:      n.URL,
				Image:    n.Image,
				Related:  n.Related,
			})
		}
		return out, nil
	})
	if err != nil {
		return nil, err
	}
	return v.([]domain.NewsItem), nil
}
