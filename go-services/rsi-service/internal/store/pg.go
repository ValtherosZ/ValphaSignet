package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/valtherosz-ui/rsi-service/internal/domain"
)

// ErrNotFound is returned by Get when no cached row exists.
var ErrNotFound = errors.New("rsi cache: not found")

// CacheEntry is a row from rsi_cache.
type CacheEntry struct {
	Value     float64
	Signal    string
	Series    []domain.RSIPoint
	UpdatedAt time.Time
}

// Store wraps a pgx connection pool for the rsi_cache table.
// Writes use the Supabase `postgres`/service_role connection which bypasses RLS
// (anon is denied via migration 009), mirroring the existing Node service_role pattern.
type Store struct {
	Pool *pgxpool.Pool
}

// New opens a connection pool against the provided DATABASE_URL.
// If the DB is unreachable, it logs a warning and returns a pool anyway —
// the server stays up (RSI still works via Finnhub without caching).
func New(ctx context.Context, databaseURL string) (*Store, error) {
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return nil, err
	}
	if err := pool.Ping(ctx); err != nil {
		fmt.Printf("[store] WARNING: DB unreachable — RSI will work without caching: %v\n", err)
	}
	return &Store{Pool: pool}, nil
}

// Close releases the connection pool.
func (s *Store) Close() { s.Pool.Close() }

// Ping verifies the database connection is alive.
func (s *Store) Ping(ctx context.Context) error {
	return s.Pool.Ping(ctx)
}

// Get returns the cached row for (userID, symbol, period). Returns ErrNotFound if absent.
func (s *Store) Get(ctx context.Context, userID, symbol string, period int) (*CacheEntry, error) {
	row := s.Pool.QueryRow(ctx, `
		SELECT value, signal, series, updated_at
		FROM rsi_cache
		WHERE user_id = $1 AND symbol = $2 AND period = $3`,
		userID, symbol, period,
	)

	var e CacheEntry
	var seriesRaw []byte
	if err := row.Scan(&e.Value, &e.Signal, &seriesRaw, &e.UpdatedAt); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, err
	}
	if len(seriesRaw) > 0 {
		if err := json.Unmarshal(seriesRaw, &e.Series); err != nil {
			return nil, err
		}
	}
	return &e, nil
}

// Upsert inserts or updates the cached RSI result for (userID, symbol, period).
func (s *Store) Upsert(ctx context.Context, userID, symbol string, period int, value float64, signal string, series []domain.RSIPoint) error {
	seriesJSON, err := json.Marshal(series)
	if err != nil {
		return err
	}
	_, err = s.Pool.Exec(ctx, `
		INSERT INTO rsi_cache (user_id, symbol, period, value, signal, series, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, now())
		ON CONFLICT (user_id, symbol, period) DO UPDATE
		  SET value      = EXCLUDED.value,
		      signal     = EXCLUDED.signal,
		      series     = EXCLUDED.series,
		      updated_at = now()`,
		userID, symbol, period, value, signal, seriesJSON,
	)
	return err
}
