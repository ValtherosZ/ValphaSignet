//! Postgres access layer.
//!
//! Wraps a `sqlx::PgPool` and exposes typed queries for the `cached_quotes`
//! table — mirroring the read-through/upsert pattern from
//! `src/lib/db/cached-quotes.ts` (fresh-by-TTL read, stale fallback, batch
//! upsert on write).
//!
//! Connection pooling is handled by sqlx's built-in pool; we don't pull
//! `deadpool` directly. Migrations live under `engine/migrations/` (item #13)
//! and are applied on boot via `Db::migrate` (also item #13).
//!
//! ## Type conversion
//!
//! The `cached_quotes` schema stores prices as `DOUBLE PRECISION` (Postgres's
//! f64), but our domain layer uses [`Decimal`](rust_decimal::Decimal) to avoid
//! float precision loss across the wire. The private [`CachedQuoteRow`]
//! struct bridges these: sqlx reads into `f64` columns, then we convert to
//! `Decimal` at the function boundary. The conversion is one-way and lossy
//! only at the f64's inherent precision (~15 digits) — acceptable for prices.

use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, Utc};
use rust_decimal::prelude::{FromPrimitive, ToPrimitive};
use rust_decimal::Decimal;
use sqlx::postgres::{PgConnectOptions, PgPool, PgPoolOptions};
use sqlx::{FromRow, QueryBuilder};

use crate::domain::{CachedQuote, WarmResult, WarmRunEntry};

/// Default pool size. Sized for a serverless function instance (Vercel
/// Fluid-Compute, low concurrent demand per instance). The engine is mostly
/// I/O-bound on upstream Finnhub calls, so a small pool is enough and avoids
/// starving the shared Supabase PgBouncer backend.
pub const DEFAULT_MAX_CONNECTIONS: u32 = 2;

/// Time we'll wait to acquire a connection from the pool before erroring.
/// Short because requests flow through a semaphore upstream — if the pool
/// is starved, the engine is in deeper trouble than a 500 can express.
pub const DEFAULT_ACQUIRE_TIMEOUT_SECS: u64 = 5;

/// Idle connection lifetime. Sqlx recycles connections to avoid stale TCP
/// sessions behind load balancers; 10 minutes matches Fly.io's defaults.
pub const DEFAULT_IDLE_TIMEOUT_SECS: u64 = 600;

/// Thin wrapper around [`PgPool`]. Wrapping in a struct leaves room for
/// future instrumentation (metrics, circuit breaker) without touching call
/// sites. Cheap to clone (PgPool is internally `Arc`'d).
#[derive(Clone)]
pub struct Db {
    pool: PgPool,
    /// Set after the first successful `ensure_schema`, so the idempotent DDL
    /// runs at most once per process instance (the first DB-needing request).
    schema_ensured: Arc<AtomicBool>,
}

/// Idempotent schema bootstrap. Mirrors
/// `engine/migrations/20240101000000_cached_quotes.sql`. Run lazily via
/// [`Db::ensure_schema`] so a fresh/empty Postgres (or one where the
/// Supabase migration pipeline never ran) is brought up automatically,
/// without any out-of-band CLI step. `IF NOT EXISTS` makes it a cheap
/// no-op once the table exists.
const CACHED_QUOTES_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS cached_quotes (
    symbol         TEXT        PRIMARY KEY,
    price          DOUBLE PRECISION NOT NULL DEFAULT 0,
    change         DOUBLE PRECISION NOT NULL DEFAULT 0,
    change_percent DOUBLE PRECISION NOT NULL DEFAULT 0,
    high           DOUBLE PRECISION NOT NULL DEFAULT 0,
    low            DOUBLE PRECISION NOT NULL DEFAULT 0,
    open           DOUBLE PRECISION NOT NULL DEFAULT 0,
    previous_close DOUBLE PRECISION NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cached_quotes_updated_at_idx
    ON cached_quotes (updated_at DESC);
"#;

/// Idempotent DDL for the `warm_runs` execution-log table. Written on every
/// warm cycle (cron or admin-triggered) so execution can be verified without
/// relying on Vercel function logs or the dashboard cron history.
const WARM_RUNS_DDL: &str = r#"
CREATE TABLE IF NOT EXISTS warm_runs (
    id          BIGSERIAL    PRIMARY KEY,
    ran_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    source      TEXT         NOT NULL,
    ok          BOOLEAN      NOT NULL,
    fresh       INTEGER      NOT NULL DEFAULT 0,
    failed      INTEGER      NOT NULL DEFAULT 0,
    ms          BIGINT       NOT NULL DEFAULT 0,
    skipped     BOOLEAN      NOT NULL DEFAULT false,
    reason      TEXT
);
CREATE INDEX IF NOT EXISTS warm_runs_ran_at_idx
    ON warm_runs (ran_at DESC);
"#;

/// Private wire-shape struct. Columns map 1:1 to the `cached_quotes` table;
/// the `f64` types match the `DOUBLE PRECISION` schema exactly.
#[derive(Debug, FromRow)]
struct CachedQuoteRow {
    symbol: String,
    price: f64,
    change: f64,
    change_percent: f64,
    high: f64,
    low: f64,
    open: f64,
    previous_close: f64,
    updated_at: DateTime<Utc>,
}

impl CachedQuoteRow {
    /// Convert the wire-shape row to the domain DTO. Any f64 that fails to
    /// convert to `Decimal` (NaN, infinity) becomes `Decimal::ZERO` — the
    /// cache layer detects zero prices and refuses to persist them.
    fn into_domain(self) -> CachedQuote {
        CachedQuote {
            symbol: self.symbol,
            price: dec(self.price),
            change: dec(self.change),
            change_percent: dec(self.change_percent),
            high: dec(self.high),
            low: dec(self.low),
            open: dec(self.open),
            previous_close: dec(self.previous_close),
            updated_at: self.updated_at,
        }
    }
}

/// f64 → Decimal conversion. Lossless for any price we'd see in production.
fn dec(f: f64) -> Decimal {
    Decimal::from_f64(f).unwrap_or(Decimal::ZERO)
}

/// Decimal → f64 conversion for writes. Lossy beyond ~15 significant digits,
/// which is far beyond any stock-price precision we'd care about.
fn to_f64(d: Decimal) -> f64 {
    d.to_f64().unwrap_or(0.0)
}

impl Db {
    /// Build a pool from a connection string. Configured once at cold start in
    /// [`crate::state::AppState::new`](crate::state::AppState::new).
    ///
    /// Uses [`PgPoolOptions::connect_lazy_with`] so **no connection is opened
    /// at boot** — the pool is created instantly and the first query opens the
    /// connection. This keeps the Postgres handshake off the serverless
    /// cold-start critical path (boot never blocks on DNS/TCP/TLS to Supabase);
    /// the first DB-needing request pays the connect instead.
    ///
    /// We connect via explicit `PgConnectOptions` (rather than
    /// `PgPoolOptions::connect(url)`) so we can disable the prepared-statement
    /// cache. Supabase's transaction-mode pooler (port 6543) multiplexes each
    /// client across backend connections, where prepared statements are NOT
    /// shared — caching them yields "prepared statement does not exist" errors
    /// at runtime. `statement_cache_capacity(0)` makes every query ad-hoc.
    pub fn connect(url: &str) -> Result<Self, sqlx::Error> {
        let opts = PgConnectOptions::from_str(url)?.statement_cache_capacity(0);
        let pool = PgPoolOptions::new()
            .max_connections(DEFAULT_MAX_CONNECTIONS)
            .acquire_timeout(Duration::from_secs(DEFAULT_ACQUIRE_TIMEOUT_SECS))
            .idle_timeout(Some(Duration::from_secs(DEFAULT_IDLE_TIMEOUT_SECS)))
            .connect_lazy_with(opts);
        Ok(Self {
            pool,
            schema_ensured: Arc::new(AtomicBool::new(false)),
        })
    }

    /// Direct access to the underlying pool for callers that need to run
    /// ad-hoc queries or transactions.
    pub fn pool(&self) -> &PgPool {
        &self.pool
    }

    /// Ensure the `cached_quotes` table exists. Runs the idempotent DDL at
    /// most once per process instance (guarded by `schema_ensured`); the
    /// first DB-needing request pays one extra cheap round-trip, every later
    /// call is a single relaxed atomic load. A failure leaves the flag unset
    /// so the next request retries — and callers already treat a DB error as
    /// a cache miss (best-effort L2), so an unreachable DB never breaks the
    /// request.
    async fn ensure_schema(&self) -> Result<(), sqlx::Error> {
        if self.schema_ensured.load(Ordering::Relaxed) {
            return Ok(());
        }
        sqlx::query(CACHED_QUOTES_DDL).execute(&self.pool).await?;
        sqlx::query(WARM_RUNS_DDL).execute(&self.pool).await?;
        self.schema_ensured.store(true, Ordering::Relaxed);
        tracing::info!("schema ensured (cached_quotes, warm_runs)");
        Ok(())
    }


    /// Read all quotes for the given symbols fresher than `cutoff`. Symbols
    /// with no row OR a stale row (older than `cutoff`) are absent from the
    /// result — the caller should diff against the input list to find what
    /// needs an upstream fetch.
    pub async fn read_fresh(
        &self,
        symbols: &[String],
        cutoff: DateTime<Utc>,
    ) -> Result<Vec<CachedQuote>, sqlx::Error> {
        if symbols.is_empty() {
            return Ok(Vec::new());
        }
        self.ensure_schema().await?;
        let rows: Vec<CachedQuoteRow> = sqlx::query_as(
            r#"SELECT symbol, price, change, change_percent,
                      high, low, open, previous_close, updated_at
                 FROM cached_quotes
                WHERE symbol = ANY($1) AND updated_at > $2"#,
        )
        .bind(symbols)
        .bind(cutoff)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(CachedQuoteRow::into_domain).collect())
    }

    /// Read most-recent quote for each symbol (regardless of TTL). The
    /// schema's `symbol` PRIMARY KEY guarantees one row per symbol, so no
    /// DISTINCT or ORDER BY needed. Used as the stale-while-revalidate
    /// fallback when fresh is empty.
    pub async fn read_stale(
        &self,
        symbols: &[String],
    ) -> Result<Vec<CachedQuote>, sqlx::Error> {
        if symbols.is_empty() {
            return Ok(Vec::new());
        }
        self.ensure_schema().await?;
        let rows: Vec<CachedQuoteRow> = sqlx::query_as(
            r#"SELECT symbol, price, change, change_percent,
                      high, low, open, previous_close, updated_at
                 FROM cached_quotes
                WHERE symbol = ANY($1)"#,
        )
        .bind(symbols)
        .fetch_all(&self.pool)
        .await?;

        Ok(rows.into_iter().map(CachedQuoteRow::into_domain).collect())
    }

    /// Bulk upsert. INSERT ... ON CONFLICT (symbol) DO UPDATE. Returns the
    /// number of rows affected (always equal to `quotes.len()` for an
    /// upsert — inserted OR updated).
    ///
    /// Empty input is a fast no-op to keep callers simple.
    pub async fn upsert_batch(
        &self,
        quotes: &[CachedQuote],
    ) -> Result<u64, sqlx::Error> {
        if quotes.is_empty() {
            return Ok(0);
        }
        self.ensure_schema().await?;

        let mut qb = QueryBuilder::new(
            "INSERT INTO cached_quotes
                (symbol, price, change, change_percent,
                 high, low, open, previous_close, updated_at) ",
        );
        qb.push_values(quotes, |mut b, q| {
            b.push_bind(&q.symbol)
                .push_bind(to_f64(q.price))
                .push_bind(to_f64(q.change))
                .push_bind(to_f64(q.change_percent))
                .push_bind(to_f64(q.high))
                .push_bind(to_f64(q.low))
                .push_bind(to_f64(q.open))
                .push_bind(to_f64(q.previous_close))
                .push_bind(q.updated_at);
        });
        qb.push(
            " ON CONFLICT (symbol) DO UPDATE SET
                  price = EXCLUDED.price,
                  change = EXCLUDED.change,
                  change_percent = EXCLUDED.change_percent,
                  high = EXCLUDED.high,
                  low = EXCLUDED.low,
                  open = EXCLUDED.open,
                  previous_close = EXCLUDED.previous_close,
                  updated_at = EXCLUDED.updated_at",
        );

        let result = qb.build().execute(&self.pool).await?;
        Ok(result.rows_affected())
    }

    /// Ping the database. Used by `/readyz` to report degradation without
    /// crashing the process.
    pub async fn ping(&self) -> Result<(), sqlx::Error> {
        sqlx::query("SELECT 1")
            .execute(&self.pool)
            .await
            .map(|_| ())
    }

    /// Record a warm-cycle result in the `warm_runs` log table. Best-effort:
    /// callers should swallow errors (a failed log write must never break a
    /// warm cycle). `source` is `"cron"` or `"admin"`.
    pub async fn insert_warm_run(
        &self,
        source: &str,
        result: &WarmResult,
    ) -> Result<(), sqlx::Error> {
        self.ensure_schema().await?;
        sqlx::query(
            r#"INSERT INTO warm_runs
                   (source, ok, fresh, failed, ms, skipped, reason)
               VALUES ($1, $2, $3, $4, $5, $6, $7)"#,
        )
        .bind(source)
        .bind(result.ok)
        .bind(result.fresh as i32)
        .bind(result.failed as i32)
        .bind(result.ms as i64)
        .bind(result.skipped)
        .bind(result.reason.as_deref())
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    /// Read the most recent warm-run entries (newest first) for observability.
    pub async fn recent_warm_runs(&self, limit: i64) -> Result<Vec<WarmRunEntry>, sqlx::Error> {
        self.ensure_schema().await?;
        let rows: Vec<WarmRunEntry> = sqlx::query_as(
            r#"SELECT id, ran_at, source, ok, fresh, failed, ms, skipped, reason
                 FROM warm_runs
                ORDER BY ran_at DESC
                LIMIT $1"#,
        )
        .bind(limit)
        .fetch_all(&self.pool)
        .await?;
        Ok(rows)
    }
}
