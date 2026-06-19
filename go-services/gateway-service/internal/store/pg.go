package store

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/valtherosz-ui/gateway-service/internal/domain"
)

// Store wraps a pgx pool for the read-only portfolio queries the HTMX fragment needs.
type Store struct {
	Pool *pgxpool.Pool
}

func New(ctx context.Context, databaseURL string) (*Store, error) {
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		fmt.Printf("[store] WARNING: DB unreachable — portfolio stats will 503: %v\n", err)
	}
	return &Store{Pool: pool}, nil
}

func (s *Store) Close() { s.Pool.Close() }

func (s *Store) Ping(ctx context.Context) error { return s.Pool.Ping(ctx) }

// PortfolioStats aggregates the user's positions (joined to cached_quotes for
// live prices) plus cash into a summary used by the HTMX fragment.
func (s *Store) PortfolioStats(ctx context.Context, userID string) (*domain.PortfolioStats, error) {
	const q = `
		SELECT
			COALESCE(SUM(a.quantity * COALESCE(cq.price, a.average_cost)), 0)::float8 AS market_value,
			COALESCE(SUM(a.quantity * a.average_cost), 0)::float8                       AS cost_basis,
			COALESCE(SUM(a.quantity *
				(COALESCE(cq.price, a.average_cost) - COALESCE(cq.previous_close, cq.price, a.average_cost))
			), 0)::float8                                                              AS daily_change,
			COUNT(a.id)::int                                                           AS positions
		FROM assets a
		LEFT JOIN cached_quotes cq ON cq.symbol = a.symbol
		WHERE a.user_id = $1 AND a.is_active = true`

	var marketValue, costBasis, dailyChange float64
	var positions int
	if err := s.Pool.QueryRow(ctx, q, userID).Scan(&marketValue, &costBasis, &dailyChange, &positions); err != nil {
		return nil, fmt.Errorf("portfolio aggregate: %w", err)
	}

	var cash float64
	if err := s.Pool.QueryRow(ctx,
		`SELECT COALESCE(cash_balance, 0)::float8 FROM wallet_settings WHERE user_id = $1`, userID,
	).Scan(&cash); err != nil {
		cash = 0 // user may not have a wallet row yet
	}

	totalValue := marketValue + cash
	prevTotal := totalValue - dailyChange
	var dailyReturn, totalReturn float64
	if prevTotal > 0 {
		dailyReturn = dailyChange / prevTotal
	}
	if costBasis > 0 {
		totalReturn = (marketValue - costBasis) / costBasis
	}

	return &domain.PortfolioStats{
		TotalValue:    totalValue,
		DailyChange:   dailyChange,
		DailyReturn:   dailyReturn,
		TotalCost:     costBasis,
		TotalReturn:   totalReturn,
		CashBalance:   cash,
		OpenPositions: positions,
	}, nil
}
