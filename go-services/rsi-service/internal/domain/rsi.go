package domain

import "time"

// Candle is a single daily close used to compute RSI.
type Candle struct {
	Date  string  // YYYY-MM-DD (UTC)
	Close float64
}

// RSIPoint is one element of the returned series.
type RSIPoint struct {
	Date  string  `json:"date"`
	Close float64 `json:"close"`
	RSI   float64 `json:"rsi"`
}

// RSIResponse is the JSON contract returned by GET /api/rsi.
// It MUST stay in sync with the TypeScript interface in
// src/hooks/queries/use-rsi.ts (RsiResponse).
type RSIResponse struct {
	Symbol    string     `json:"symbol"`
	Period    int        `json:"period"`
	Value     float64    `json:"value"`
	Signal    string     `json:"signal"` // overbought | oversold | neutral
	UpdatedAt time.Time  `json:"updated_at"`
	Series    []RSIPoint `json:"series"`
}

// ErrorResponse is the standard error payload.
type ErrorResponse struct {
	Error string `json:"error"`
}

// ComputeRSI computes Wilder's RSI over the provided daily closes.
// It returns a slice aligned with `candles` (same length). Entries with
// index < period are left as 0 (undefined). Callers should only consume
// entries at index >= period.
func ComputeRSI(candles []Candle, period int) []float64 {
	n := len(candles)
	out := make([]float64, n)
	if n <= period || period < 1 {
		return out
	}

	var gainSum, lossSum float64
	for i := 1; i <= period; i++ {
		ch := candles[i].Close - candles[i-1].Close
		if ch >= 0 {
			gainSum += ch
		} else {
			lossSum -= ch
		}
	}
	avgGain := gainSum / float64(period)
	avgLoss := lossSum / float64(period)
	out[period] = rsiFromAverages(avgGain, avgLoss)

	for i := period + 1; i < n; i++ {
		ch := candles[i].Close - candles[i-1].Close
		var gain, loss float64
		if ch >= 0 {
			gain = ch
		} else {
			loss = -ch
		}
		avgGain = (avgGain*float64(period-1) + gain) / float64(period)
		avgLoss = (avgLoss*float64(period-1) + loss) / float64(period)
		out[i] = rsiFromAverages(avgGain, avgLoss)
	}
	return out
}

func rsiFromAverages(avgGain, avgLoss float64) float64 {
	switch {
	case avgLoss == 0 && avgGain == 0:
		return 50
	case avgLoss == 0:
		return 100
	default:
		rs := avgGain / avgLoss
		return 100 - (100 / (1 + rs))
	}
}

// SignalFromRSI classifies an RSI value into a trading signal.
func SignalFromRSI(v float64) string {
	switch {
	case v >= 70:
		return "overbought"
	case v <= 30:
		return "oversold"
	default:
		return "neutral"
	}
}
