//! Portfolio aggregation endpoint.
//!
//! The engine's heavy-compute path: takes positions + cost basis from the
//! request body, fetches live quotes for every symbol concurrently, then
//! computes per-position and portfolio-wide PnL/market-value statistics.
//!
//! Per the architectural contract: the user's Clerk identity and their
//! holdings are already verified by the Go API gateway BEFORE this handler
//! runs. We never touch auth or the holdings store here.

use axum::{extract::{Query, State}, Json};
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
    /// Caller-supplied user id. Used only on the BFF-secret path (the BFF is
    /// trusted). On the browser-JWT path the verified `sub` from the token is
    /// preferred and this field is ignored.
    pub user_id: String,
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

pub async fn stats(
	state: State<SharedState>,
	query: Query<StatsQuery>,
	// Present only on the browser-JWT path (inserted by the dual-auth
	// middleware). `Option<Extension<_>>` is an optional axum extractor.
	auth_user: Option<axum::Extension<crate::auth::AuthUser>>,
	payload: Json<StatsRequest>,
) -> Result<Json<PortfolioStats>, EngineError> {
	if payload.positions.is_empty() {
		return Err(EngineError::BadRequest { field: "positions" });
	}

	// Prefer the verified JWT subject over the body field: the browser path
	// can't spoof another user's id. The BFF-secret path has no `AuthUser`,
	// so it falls back to the trusted body value.
	let user_id = auth_user
		.map(|e| e.0.user_id.to_string())
		.unwrap_or_else(|| payload.0.user_id.clone());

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
		user_id,
		as_of: Utc::now(),
        market_value: Decimal::ZERO,
        total_cost_basis: Decimal::ZERO,
        unrealized_pnl: Decimal::ZERO,
        unrealized_pnl_pct: Decimal::ZERO,
        day_pnl: Decimal::ZERO,
        day_pnl_pct: Decimal::ZERO,
        positions,
    };

    tracing::debug!(
        "portfolio-stats user_id={} as_of={} positions={}",
        stats.user_id,
        stats.as_of,
        stats.positions.len()
    );

    Ok(Json(stats))
}
