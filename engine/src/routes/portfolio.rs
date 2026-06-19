//! Portfolio aggregation endpoint.
//!
//! The engine's heavy-compute path: takes positions + cost basis from the
//! request body, fetches live quotes for every symbol concurrently, then
//! computes per-position and portfolio-wide PnL/market-value statistics.
//!
//! Per the architectural contract: the user's Clerk identity and their
//! holdings are already verified by the Go API gateway BEFORE this handler
//! runs. We never touch auth or the holdings store here.

use actix_web::{get, web};
use chrono::Utc;
use rust_decimal::Decimal;
use serde::Deserialize;

use crate::{
    domain::{PortfolioStats, PositionStats},
    error::EngineError,
    state::SharedState,
};

#[derive(Debug, Deserialize)]
pub struct StatsRequest {
    pub user_id: uuid::Uuid,
    pub positions: Vec<PositionInput>,
}

#[derive(Debug, Deserialize)]
pub struct PositionInput {
    pub symbol: String,
    pub quantity: Decimal,
    pub avg_cost: Decimal,
}

#[derive(Debug, Default, Deserialize)]
pub struct StatsQuery {
    /// When true, skip the upstream quote batch and use the last cached price.
    #[serde(default)]
    pub use_cache: bool,
}

#[get("/api/portfolio-stats")]
pub async fn stats(
    state: web::Data<SharedState>,
    query: web::Query<StatsQuery>,
    payload: web::Json<StatsRequest>,
) -> Result<web::Json<PortfolioStats>, EngineError> {
    if payload.positions.is_empty() {
        return Err(EngineError::BadRequest { field: "positions" });
    }

    // TODO(next iteration): fetch live quotes for every symbol concurrently
    // via `futures_util::future::join_all`, keeping the engine as the single
    // owner of upstream provider fan-out. Then compute market_value / pnl
    // per position below.
    let _ = (&state, query.use_cache);

    let positions = payload
        .positions
        .iter()
        .map(|p| PositionStats {
            symbol: p.symbol.clone(),
            quantity: p.quantity,
            avg_cost: p.avg_cost,
            last_price: Decimal::ZERO,
            market_value: Decimal::ZERO,
            unrealized_pnl: Decimal::ZERO,
            unrealized_pnl_pct: Decimal::ZERO,
        })
        .collect::<Vec<_>>();

    let stats = PortfolioStats {
        user_id: payload.into_inner().user_id,
        as_of: Utc::now(),
        market_value: Decimal::ZERO,
        total_cost_basis: Decimal::ZERO,
        unrealized_pnl: Decimal::ZERO,
        unrealized_pnl_pct: Decimal::ZERO,
        day_pnl: Decimal::ZERO,
        day_pnl_pct: Decimal::ZERO,
        positions,
    };

    log::debug!(
        "portfolio-stats user_id={} as_of={} positions={}",
        stats.user_id,
        stats.as_of,
        stats.positions.len()
    );

    Ok(web::Json(stats))
}
