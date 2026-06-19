package market

import (
	"context"
	"fmt"
	"log"
	"os"

	"github.com/valtherosz-ui/rsi-service/internal/domain"
)

// Fallback is a Provider that tries each wrapped provider in order and returns
// the first successful result. This keeps RSI working when the primary source
// (Yahoo) blocks the server's datacenter IP — the next provider (Finnhub) is
// used instead. If every provider fails, the last error is returned.
type Fallback struct {
	Providers []Provider
	log       *log.Logger
}

// NewFallback builds a Fallback from the given providers, tried in order.
func NewFallback(providers ...Provider) *Fallback {
	return &Fallback{
		Providers: providers,
		log:       log.New(os.Stdout, "[market] ", log.LstdFlags),
	}
}

// DailyCloses delegates to each provider until one succeeds.
func (f *Fallback) DailyCloses(ctx context.Context, symbol string, from, to int64) ([]domain.Candle, error) {
	var lastErr error
	for _, p := range f.Providers {
		candles, err := p.DailyCloses(ctx, symbol, from, to)
		if err == nil {
			return candles, nil
		}
		f.log.Printf("provider %T failed for %s: %v; trying next", p, symbol, err)
		lastErr = err
	}
	if lastErr == nil {
		lastErr = fmt.Errorf("no market providers configured")
	}
	return nil, lastErr
}
