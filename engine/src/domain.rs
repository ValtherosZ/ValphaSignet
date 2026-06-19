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
use uuid::Uuid;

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
    pub volume: u64,
}

/// Candle resolution. Wire format mirrors Finnhub's resolution codes.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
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
    pub user_id: Uuid,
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
