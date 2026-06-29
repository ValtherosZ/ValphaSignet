//! Typed request/response DTOs.
//!
//! These shapes are the AUTHORITATIVE contract between the Rust engine and
//! the Go API Gateway. The Go side MUST mirror them exactly; the TanStack
//! Start BFF consumes them through the gateway (never directly).
//!
//! All monetary values use `rust_decimal::Decimal`, which serializes as a
//! JSON string by default — preventing float precision loss across the
//! TypeScript <-> Go <-> Rust JSON boundary.

use chrono::{DateTime, Utc};
use rust_decimal::Decimal;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// Top-of-book quote.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Quote {
    pub symbol: String,
    pub price: Decimal,
    pub prev_close: Option<Decimal>,
    pub timestamp: DateTime<Utc>,
}

/// OHLC candle for a single timestamp.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Candle {
    pub timestamp: DateTime<Utc>,
    pub open: Decimal,
    pub high: Decimal,
    pub low: Decimal,
    pub close: Decimal,
    pub volume: f64,
}

/// Candle resolution. Wire format mirrors Finnhub's resolution codes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Resolution {
    #[serde(rename = "1")]
    OneMinute,
    #[serde(rename = "5")]
    FiveMinutes,
    #[serde(rename = "15")]
    FifteenMinutes,
    #[serde(rename = "60")]
    Hourly,
    #[serde(rename = "D")]
    Daily,
}

/// Aggregated portfolio statistics — the engine's heaviest compute path.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortfolioStats {
    /// Clerk user id (string, e.g. `user_3DO9...`). String rather than Uuid
    /// because Clerk identity is opaque text app-wide (Supabase `user_id` is
    /// TEXT; see migration 005).
    pub user_id: String,
    pub as_of: DateTime<Utc>,
    pub market_value: Decimal,
    pub total_cost_basis: Decimal,
    pub unrealized_pnl: Decimal,
    pub unrealized_pnl_pct: Decimal,
    pub day_pnl: Decimal,
    pub day_pnl_pct: Decimal,
    pub positions: Vec<PositionStats>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PositionStats {
    pub symbol: String,
    pub quantity: Decimal,
    pub avg_cost: Decimal,
    pub last_price: Decimal,
    pub market_value: Decimal,
    pub unrealized_pnl: Decimal,
    pub unrealized_pnl_pct: Decimal,
}

/// Inbound WS frame from the Go gateway (subscribe / unsubscribe).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WsCommand {
    Subscribe { symbols: Vec<String> },
    Unsubscribe { symbols: Vec<String> },
}

/// Outbound WS frame to the Go gateway (trade tick / ack / error).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum WsEvent {
    Trade {
        symbol: String,
        price: Decimal,
        timestamp: DateTime<Utc>,
    },
    Subscribed {
        symbols: Vec<String>,
    },
    Error {
        message: String,
    },
}

// =========================================================================
// Phase 2 additions — quote cache, batch fetch, cron/admin responses.
// All monetary values use `rust_decimal::Decimal`, serializing as a JSON
// string to preserve precision across the SvelteKit <-> Rust boundary.
// =========================================================================

/// Persistent quote row. Mirrors the `cached_quotes` Postgres table and the
/// TS `CachedQuote` interface in `src/lib/db/cached-quotes.ts`.
///
/// Both L1 (moka) and L2 (Postgres) layers use this exact shape so a cache
/// hit requires zero transformation before being served.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedQuote {
    pub symbol: String,
    pub price: Decimal,
    pub change: Decimal,
    pub change_percent: Decimal,
    pub high: Decimal,
    pub low: Decimal,
    pub open: Decimal,
    pub previous_close: Decimal,
    pub updated_at: DateTime<Utc>,
}

/// Response shape for `GET /quotes/batch?symbols=...`.
///
/// Fresh entries satisfy the requested TTL; stale are older but still served
/// as last-known-good so the frontend can render instead of erroring. Missing
/// symbols are reported so the BFF can decide whether to retry or warn.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuoteBatchResponse {
    pub fresh: Vec<CachedQuote>,
    pub stale: Vec<CachedQuote>,
    pub missing: Vec<String>,
}

/// Response from `POST /cron/warm` and `POST /admin/refresh`.
///
/// `skipped` indicates the cron short-circuited (market closed, missing
/// config) without fetching. `reason` is a human-readable explanation when
/// `ok` is false or `skipped` is true. Field names mirror the TS
/// `WarmResult` in `src/lib/server/warm.ts` for an easy proxy swap.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WarmResult {
    pub ok: bool,
    pub fresh: u32,
    pub failed: u32,
    pub ms: u64,
    pub skipped: bool,
    pub reason: Option<String>,
}

/// One row from the `warm_runs` execution log. Written on every warm cycle
/// (cron or admin-triggered) for durable observability — queryable via
/// `GET /admin/warm-runs` without relying on Vercel function logs.
///
/// All fields are simple scalar types (no `Decimal`), so this struct serves
/// double duty as the sqlx `FromRow` row-mapping type AND the JSON response
/// DTO — no separate private wire-shape struct needed.
#[derive(Debug, Clone, Serialize, FromRow)]
pub struct WarmRunEntry {
    pub id: i64,
    pub ran_at: DateTime<Utc>,
    pub source: String,
    pub ok: bool,
    pub fresh: i32,
    pub failed: i32,
    pub ms: i64,
    pub skipped: bool,
    pub reason: Option<String>,
}

/// Candle-response wrapper. Carries the symbol + resolution so the BFF
/// doesn't have to thread them alongside the body — useful when fanning out
/// to multiple symbols and merging.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CandleResponse {
    pub symbol: String,
    pub resolution: Resolution,
    pub candles: Vec<Candle>,
}

/// Market news item. Mirrors the subset of Finnhub's `/news` fields the
/// frontend renders. Unmapped Finnhub fields are dropped at the engine
/// boundary to keep the wire contract narrow.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsItem {
    pub id: u64,
    pub headline: String,
    pub summary: String,
    pub url: String,
    pub source: String,
    pub published_at: DateTime<Utc>,
    pub related_symbols: Vec<String>,
    pub image_url: Option<String>,
}
